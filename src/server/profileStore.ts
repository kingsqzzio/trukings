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

function normalizeProfile(p: PartnerProfile): PartnerProfile {
  const played = Number(p.matches_played || 0);
  const won = Number(p.matches_won || 0);
  const lost =
    typeof p.matches_lost === 'number' ? p.matches_lost : Math.max(0, played - won);
  return {
    ...p,
    matches_played: played,
    matches_won: won,
    matches_lost: lost,
    stats_1v1: p.stats_1v1
      ? {
          played: Number(p.stats_1v1.played || 0),
          won: Number(p.stats_1v1.won || 0),
          lost: Number(p.stats_1v1.lost || 0),
        }
      : { played: 0, won: 0, lost: 0 },
    stats_2v2: p.stats_2v2
      ? {
          played: Number(p.stats_2v2.played || 0),
          won: Number(p.stats_2v2.won || 0),
          lost: Number(p.stats_2v2.lost || 0),
        }
      : { played: 0, won: 0, lost: 0 },
  };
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
    matches_lost: 0,
    stats_1v1: { played: 0, won: 0, lost: 0 },
    stats_2v2: { played: 0, won: 0, lost: 0 },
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
    !normalized.endsWith('@kings.qzz.io') &&
    !normalized.endsWith('@kings.hub')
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
    const normalized = normalizeProfile(existing);
    if (isRealEmail(userEmail) && normalized.userEmail !== userEmail) {
      const updated = { ...normalized, userEmail, updated_at: Date.now() };
      memoryStore.set(userId, updated);
      persistAll();
      return updated;
    }
    return normalized;
  }

  // Recover existing profile by verified email (e.g., logging in from Android APK via Google Sign-In)
  const matchedByEmail = findByEmail(userEmail);
  if (matchedByEmail) {
    const recovered: PartnerProfile = normalizeProfile({
      ...matchedByEmail,
      userId,
      userEmail: userEmail || matchedByEmail.userEmail,
      updated_at: Date.now(),
    });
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
  const updated = normalizeProfile({ ...profile, updated_at: Date.now() });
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

export function updateProfileDisplayName(
  userId: string,
  userEmail: string,
  displayName: string
): PartnerProfile {
  const clean = displayName.trim().slice(0, 22);
  const current = getPartnerProfile(userId, userEmail);
  return savePartnerProfile({
    ...current,
    display_name: clean || current.display_name,
  });
}

export function hydratePartnerProfile(
  userId: string,
  userEmail: string,
  incoming: Partial<PartnerProfile>
): PartnerProfile {
  ensureLoaded();
  const existing = getPartnerProfile(userId, userEmail);
  const incomingPlayed = Number(incoming.matches_played || 0);
  const incomingHands = Number(incoming.hands_observed || 0);
  const incomingUpdated = Number(incoming.updated_at || 0);

  const shouldHydrate =
    (existing.matches_played === 0 && existing.hands_observed === 0 && (incomingPlayed > 0 || incomingHands > 0 || Boolean(incoming.display_name))) ||
    incomingPlayed > existing.matches_played ||
    incomingHands > existing.hands_observed ||
    (incomingPlayed === existing.matches_played &&
      incomingHands === existing.hands_observed &&
      incomingUpdated > (existing.updated_at || 0));

  if (!shouldHydrate) {
    return existing;
  }

  const merged = normalizeProfile({
    ...existing,
    ...incoming,
    matches_lost:
      typeof incoming.matches_lost === 'number'
        ? incoming.matches_lost
        : Math.max(0, incomingPlayed - Number(incoming.matches_won ?? existing.matches_won ?? 0)),
    userId: existing.userId,
    userEmail: isRealEmail(userEmail)
      ? userEmail
      : isRealEmail(incoming.userEmail || '')
        ? String(incoming.userEmail)
        : existing.userEmail,
    updated_at: Math.max(Date.now(), incomingUpdated),
  });

  memoryStore.set(existing.userId, merged);
  if (isRealEmail(merged.userEmail)) {
    const target = merged.userEmail.trim().toLowerCase();
    for (const [key, entry] of memoryStore.entries()) {
      if (key !== existing.userId && (entry.userEmail || '').trim().toLowerCase() === target) {
        memoryStore.set(key, { ...merged, userId: key });
      }
    }
  }
  persistAll();
  return merged;
}

export function resetPartnerProfile(userId: string, userEmail: string): PartnerProfile {
  ensureLoaded();
  const existing = memoryStore.get(userId);
  const preservedName = existing?.display_name;
  const fresh: PartnerProfile = {
    ...createDefaultProfile(userId, userEmail),
    ...(preservedName ? { display_name: preservedName } : {}),
  };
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
