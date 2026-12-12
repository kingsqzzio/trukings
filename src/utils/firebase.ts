import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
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

export async function saveProfileToFirestore(profile: PartnerProfile): Promise<void> {
  if (!profile.userId) return;
  const path = `partner_profiles/${profile.userId}`;
  try {
    const payload = {
      userId: profile.userId,
      userEmail: profile.userEmail || '',
      display_name: profile.display_name || 'Jugador',
      bluff_rate: Number(profile.bluff_rate || 0.2),
      ley_tendency: Number(profile.ley_tendency || 0.3),
      aggression_score: Number(profile.aggression_score || 0.45),
      query_trust: Number(profile.query_trust || 0.8),
      hands_observed: Number(profile.hands_observed || 0),
      matches_played: Number(profile.matches_played || 0),
      matches_won: Number(profile.matches_won || 0),
      matches_lost: Number(profile.matches_lost || 0),
      stats_1v1: profile.stats_1v1 || { played: 0, won: 0, lost: 0 },
      stats_2v2: profile.stats_2v2 || { played: 0, won: 0, lost: 0 },
      last_adaptation_note: (profile.last_adaptation_note || '').slice(0, 500),
      updated_at: Date.now(),
    };
    await setDoc(doc(db, 'partner_profiles', profile.userId), payload);
  } catch (error) {
    // Non-blocking in guest mode or when local server store has already persisted
    console.warn('[TruKings Firebase] Firestore profile sync note:', error);
  }
}

export async function fetchProfileFromFirestore(userId: string): Promise<PartnerProfile | null> {
  if (!userId) return null;
  const path = `partner_profiles/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'partner_profiles', userId));
    if (snap.exists()) {
      return snap.data() as PartnerProfile;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
  return null;
}
