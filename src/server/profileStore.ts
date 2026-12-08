import fs from 'fs';
import path from 'path';
import type { PartnerProfile } from '../shared/trucoTypes.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const PROFILES_FILE = path.resolve(DATA_DIR, 'partner_profiles.json');

// Path confinement guard
if (!PROFILES_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid profile store path');
}

const memoryStore = new Map<string, PartnerProfile>();

function ensureLoaded() {
  if (memoryStore.size > 0) return;
  try {
    if (fs.existsSync(PROFILES_FILE)) {
      const raw = fs.readFileSync(PROFILES_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, PartnerProfile>;
      for (const [k, v] of Object.entries(parsed)) {
        memoryStore.set(k, v);
      }
    }
  } catch {
    // Start fresh if file cannot be read
  }
}

function persistAll() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const obj: Record<string, PartnerProfile> = {};
    for (const [k, v] of memoryStore.entries()) {
      obj[k] = v;
    }
    fs.writeFileSync(PROFILES_FILE, JSON.stringify(obj, null, 2), 'utf-8');
  } catch {
    // Non-fatal in read-only environments; memoryStore remains active
  }
}

export function createDefaultProfile(userId: string, userEmail: string): PartnerProfile {
  return {
    userId,
    userEmail,
    bluff_rate: 0.2,
    ley_tendency: 0.3,
    aggression_score: 0.45,
    query_trust: 0.8,
    hands_observed: 0,
    matches_played: 0,
    matches_won: 0,
    last_adaptation_note:
      'Perfil inicial calibrado: juego equilibrado esperando las primeras manos juntos.',
    updated_at: Date.now(),
  };
}

function isRealEmail(email: string): boolean {
  const normalized = (email || '').trim().toLowerCase();
  return (
    normalized.includes('@') &&
    !normalized.endsWith('@local.preview') &&
    !normalized.endsWith('@kings.qzz.io')
  );
}

function findByEmail(email: string): PartnerProfile | undefined {
  if (!isRealEmail(email)) return undefined;
  const target = email.trim().toLowerCase();
  for (const profile of memoryStore.values()) {
    if ((profile.userEmail || '').trim().toLowerCase() === target) {
      return profile;
    }
  }
  return undefined;
}

export function getPartnerProfile(userId: string, userEmail: string): PartnerProfile {
  ensureLoaded();
  const existing = memoryStore.get(userId);
  if (existing) {
    if (isRealEmail(userEmail) && existing.userEmail !== userEmail) {
      const updated = { ...existing, userEmail, updated_at: Date.now() };
      memoryStore.set(userId, updated);
      persistAll();
      return updated;
    }
    return existing;
  }

  // Recover existing profile by verified email (e.g., logging in from Android APK via Google Sign-In)
  const matchedByEmail = findByEmail(userEmail);
  if (matchedByEmail) {
    const recovered: PartnerProfile = {
      ...matchedByEmail,
      userId,
      userEmail: userEmail || matchedByEmail.userEmail,
      updated_at: Date.now(),
    };
    memoryStore.set(userId, recovered);
    persistAll();
    return recovered;
  }

  const fresh = createDefaultProfile(userId, userEmail);
  memoryStore.set(userId, fresh);
  persistAll();
  return fresh;
}

export function savePartnerProfile(profile: PartnerProfile): PartnerProfile {
  ensureLoaded();
  const updated = { ...profile, updated_at: Date.now() };
  memoryStore.set(profile.userId, updated);
  if (isRealEmail(updated.userEmail)) {
    const target = updated.userEmail.trim().toLowerCase();
    for (const [key, entry] of memoryStore.entries()) {
      if (key !== profile.userId && (entry.userEmail || '').trim().toLowerCase() === target) {
        memoryStore.set(key, { ...updated, userId: key });
      }
    }
  }
  persistAll();
  return updated;
}

export function resetPartnerProfile(userId: string, userEmail: string): PartnerProfile {
  ensureLoaded();
  const fresh = createDefaultProfile(userId, userEmail);
  memoryStore.set(userId, fresh);
  if (isRealEmail(userEmail)) {
    const target = userEmail.trim().toLowerCase();
    for (const [key, entry] of memoryStore.entries()) {
      if (key !== userId && (entry.userEmail || '').trim().toLowerCase() === target) {
        memoryStore.set(key, { ...fresh, userId: key });
      }
    }
  }
  persistAll();
  return fresh;
}
