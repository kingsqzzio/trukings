import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import type { PartnerProfile } from '../shared/trucoTypes';

export const firebaseConfig = {
  projectId: 'calculadora-87786648-ecaef',
  appId: '1:398666941265:web:2ffc0e04bbcf2e97ffc970',
  apiKey: 'AIzaSyAaeCDFaRzd5O8KfX2bBhaJ1C9ObOiOcIw',
  authDomain: 'calculadora-87786648-ecaef.firebaseapp.com',
  firestoreDatabaseId: 'ai-studio-trukings-0390e57e-b31e-43e9-803b-e569ad8e664c',
  storageBucket: 'calculadora-87786648-ecaef.firebasestorage.app',
  messagingSenderId: '398666941265',
  measurementId: '',
  oAuthClientId: '398666941265-pobjnguvd1nm7g2tpvle430oju00vghc.apps.googleusercontent.com',
  recaptchaSiteKey: '',
};

export const app =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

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
  path: string | null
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
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Connection validation test as required by Firebase guidelines
export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('[TruKings Firebase] Offline or unreachable configuration.');
    }
    return false;
  }
}

// Test connection on module load
if (typeof window !== 'undefined') {
  testConnection().catch(() => {});
}

export function normalizeCanonicalEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const clean = email.trim().toLowerCase();
  if (clean.includes('@') && clean.length >= 5) {
    return clean;
  }
  return null;
}

const LINKED_EMAIL_KEY = 'trukings_linked_email';
const REMEMBERED_EMAILS_KEY = 'trukings_remembered_emails';

export function getLinkedEmail(): string | null {
  if (typeof window === 'undefined') return null;
  const stored = localStorage.getItem(LINKED_EMAIL_KEY);
  return normalizeCanonicalEmail(stored);
}

export function setLinkedEmail(email: string): string | null {
  if (typeof window === 'undefined') return null;
  const canonical = normalizeCanonicalEmail(email);
  if (canonical) {
    localStorage.setItem(LINKED_EMAIL_KEY, canonical);
    addRememberedEmail(canonical);
    return canonical;
  }
  return null;
}

export function clearLinkedEmail(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(LINKED_EMAIL_KEY);
  }
}

export function getRememberedEmails(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(REMEMBERED_EMAILS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (Array.isArray(list)) {
      return list.filter((e) => typeof e === 'string' && e.includes('@'));
    }
  } catch {
    // Ignore JSON parse errors
  }
  return [];
}

export function addRememberedEmail(email: string): void {
  if (typeof window === 'undefined') return;
  const canonical = normalizeCanonicalEmail(email);
  if (!canonical) return;
  const current = getRememberedEmails();
  const next = [canonical, ...current.filter((e) => e !== canonical)].slice(0, 5);
  localStorage.setItem(REMEMBERED_EMAILS_KEY, JSON.stringify(next));
}

export function removeRememberedEmail(email: string): void {
  if (typeof window === 'undefined') return;
  const canonical = normalizeCanonicalEmail(email);
  if (!canonical) return;
  const current = getRememberedEmails();
  const next = current.filter((e) => e !== canonical);
  localStorage.setItem(REMEMBERED_EMAILS_KEY, JSON.stringify(next));
  if (getLinkedEmail() === canonical) {
    clearLinkedEmail();
  }
}

/**
 * Saves partner profile & statistics to Firestore under the canonical user_data/<email>/profile/main path
 * matching ChronoTask cloud architecture.
 */
export async function saveProfileToFirestore(
  profile: PartnerProfile,
  emailOverride?: string
): Promise<void> {
  const targetEmail =
    normalizeCanonicalEmail(emailOverride) ||
    normalizeCanonicalEmail(profile.userEmail) ||
    getLinkedEmail();

  const payload = {
    userId: profile.userId || targetEmail || 'user',
    userEmail: targetEmail || profile.userEmail || '',
    display_name: (profile.display_name || 'Jugador').slice(0, 32),
    bluff_rate: Number(profile.bluff_rate ?? 0.2),
    ley_tendency: Number(profile.ley_tendency ?? 0.3),
    aggression_score: Number(profile.aggression_score ?? 0.45),
    query_trust: Number(profile.query_trust ?? 0.8),
    hands_observed: Number(profile.hands_observed ?? 0),
    matches_played: Number(profile.matches_played ?? 0),
    matches_won: Number(profile.matches_won ?? 0),
    matches_lost: Number(
      profile.matches_lost ?? Math.max(0, (profile.matches_played || 0) - (profile.matches_won || 0))
    ),
    stats_1v1: profile.stats_1v1 || { played: 0, won: 0, lost: 0 },
    stats_2v2: profile.stats_2v2 || { played: 0, won: 0, lost: 0 },
    last_adaptation_note: (profile.last_adaptation_note || '').slice(0, 500),
    updated_at: Date.now(),
  };

  try {
    // 1. Save to canonical user_data/<email>/profile/main
    if (targetEmail) {
      const canonicalPath = `user_data/${targetEmail}/profile/main`;
      await setDoc(doc(db, 'user_data', targetEmail, 'profile', 'main'), payload);
    }

    // 2. Also save to partner_profiles/<profileId> for legacy/server compatibility
    if (profile.userId) {
      await setDoc(doc(db, 'partner_profiles', profile.userId), payload);
    }
  } catch (error) {
    console.warn('[TruKings Firebase] Firestore profile sync notice:', error);
  }
}

/**
 * Loads profile from Firestore using canonical email key: user_data/<email>/profile/main
 */
export async function fetchProfileFromFirestore(
  emailOrUserId: string
): Promise<PartnerProfile | null> {
  const canonicalEmail = normalizeCanonicalEmail(emailOrUserId);

  if (canonicalEmail) {
    try {
      const canonicalSnap = await getDoc(
        doc(db, 'user_data', canonicalEmail, 'profile', 'main')
      );
      if (canonicalSnap.exists()) {
        return canonicalSnap.data() as PartnerProfile;
      }
    } catch {
      // Fallback below
    }
  }

  // Fallback to partner_profiles
  try {
    const snap = await getDoc(doc(db, 'partner_profiles', emailOrUserId));
    if (snap.exists()) {
      return snap.data() as PartnerProfile;
    }
  } catch (error) {
    // Non fatal
  }

  return null;
}

/**
 * Real-time bidirectional subscription matching ChronoTask:
 * Listens on user_data/<email>/profile/main and calls onUpdate whenever stats update in cloud.
 */
export function subscribeToProfileFromFirestore(
  email: string,
  onUpdate: (profile: PartnerProfile) => void
): () => void {
  const canonicalEmail = normalizeCanonicalEmail(email);
  if (!canonicalEmail) return () => {};

  const profileDoc = doc(db, 'user_data', canonicalEmail, 'profile', 'main');
  const unsubscribe = onSnapshot(
    profileDoc,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as PartnerProfile;
        onUpdate(data);
      }
    },
    (err) => {
      console.warn('[TruKings Firebase] onSnapshot error on user_data:', err.message);
    }
  );

  return unsubscribe;
}
