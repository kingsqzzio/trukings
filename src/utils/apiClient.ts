import type {
  GameMode,
  KingsUser,
  PartnerProfile,
  RoomSummary,
  TrucoGameState,
} from '../shared/trucoTypes';
import { getLinkedEmail } from './firebase';

declare global {
  interface Window {
    TruKingsAndroidAuthToken?: string;
    __trukingsOnGoogleAccountSelected?: (email: string) => void;
    __trukingsOnGoogleAccountCancelled?: () => void;
    TruKingsNative?: {
      getGoogleIdToken?: () => string | null;
      isLocalApk?: () => boolean;
      pickGoogleAccount?: () => void;
      signOut?: () => void;
      checkForUpdates?: () => void;
      getAppVersion?: () => string;
      speakCanto?: (phrase: string, gender: string, pitch: number, rate: number) => boolean;
      stopSpeech?: () => void;
      isWifiConnected?: () => boolean;
      getNetworkType?: () => string;
    };
  }
}

export function openNativeGoogleAccountPicker(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (typeof window.TruKingsNative?.pickGoogleAccount === 'function') {
      window.TruKingsNative.pickGoogleAccount();
      return true;
    }
  } catch {
    // Ignore native bridge error outside Android APK
  }
  return false;
}

export const BASE_PATH = '/trukings';
export const DIRECT_RENDER_HOST = 'trukings.onrender.com';
export const DIRECT_RENDER_ORIGIN = `https://${DIRECT_RENDER_HOST}`;

let verifiedSessionUser: KingsUser | null = null;

export function isLocalApkEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.TruKingsNative?.isLocalApk?.()) {
      return true;
    }
  } catch {
    // Ignore native bridge access issues
  }
  return (
    window.location.protocol === 'https:' &&
    window.location.hostname === 'localhost'
  );
}

export function getApiUrl(path: string): string {
  if (isLocalApkEnvironment()) {
    return `${DIRECT_RENDER_ORIGIN}${path}`;
  }
  return path;
}

export function getShareInviteUrl(roomCode: string): string {
  const cleanCode = encodeURIComponent(roomCode.trim().toUpperCase());
  if (typeof window === 'undefined' || isLocalApkEnvironment()) {
    return `${DIRECT_RENDER_ORIGIN}${BASE_PATH}/?room=${cleanCode}`;
  }
  return `${window.location.origin}${window.location.pathname}?room=${cleanCode}`;
}

function buildLocalFallbackProfile(user: KingsUser): PartnerProfile {
  return {
    userId: user.id,
    userEmail: user.email,
    display_name: user.name,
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
    updated_at: 0,
  };
}

function getNativeGoogleIdToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const bridged = window.TruKingsNative?.getGoogleIdToken?.();
    if (bridged && bridged.trim().length > 0) return bridged.trim();
  } catch {
    // Ignore bridge unavailability in web browsers
  }
  if (window.TruKingsAndroidAuthToken && window.TruKingsAndroidAuthToken.trim().length > 0) {
    return window.TruKingsAndroidAuthToken.trim();
  }
  return null;
}

export function getOrCreateClientIdentity(): { clientId: string; clientName: string } {
  if (verifiedSessionUser) {
    return {
      clientId: verifiedSessionUser.id,
      clientName: verifiedSessionUser.name || 'Jugador',
    };
  }
  if (typeof window === 'undefined') {
    return { clientId: 'preview_player_1', clientName: 'Jugador Local' };
  }
  let clientId = localStorage.getItem('trukings_client_id');
  if (!clientId) {
    clientId = sessionStorage.getItem('trukings_client_id') || `p_${Math.random().toString(36).slice(2, 9)}`;
    localStorage.setItem('trukings_client_id', clientId);
  }
  const linked = getLinkedEmail();
  const storedName =
    localStorage.getItem('trukings_client_name') ||
    sessionStorage.getItem('trukings_client_name');
  const clientName =
    storedName || (linked ? linked.split('@')[0] : null) || 'Jugador';
  return { clientId, clientName };
}

export function setLocalPlayerName(name: string) {
  if (typeof window !== 'undefined' && name.trim()) {
    const clean = name.trim().slice(0, 22);
    localStorage.setItem('trukings_client_name', clean);
    sessionStorage.setItem('trukings_client_name', clean);
    if (verifiedSessionUser) {
      verifiedSessionUser = { ...verifiedSessionUser, name: clean };
    }
  }
}

export function saveActiveRoomCode(code: string) {
  if (typeof window !== 'undefined' && code.trim()) {
    localStorage.setItem('trukings_active_room_code', code.trim().toUpperCase());
  }
}

export function getActiveRoomCode(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('trukings_active_room_code') || null;
}

export function clearActiveRoomCode() {
  if (typeof window !== 'undefined') {
    localStorage.removeItem('trukings_active_room_code');
  }
}

function authHeaders(): Record<string, string> {
  const { clientId, clientName } = getOrCreateClientIdentity();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-client-id': clientId,
    'x-client-name': clientName,
  };
  const linked = getLinkedEmail();
  if (linked) {
    headers['x-linked-email'] = linked;
  }
  const nativeToken = getNativeGoogleIdToken();
  if (nativeToken) {
    headers.Authorization = `Bearer ${nativeToken}`;
  }
  return headers;
}

export interface ActiveRoomInfo {
  roomId: string;
  roomCode: string;
  mode: GameMode;
  scores: [number, number];
  mySeat: number;
  myTeam: number;
  phase: string;
}

export async function fetchMyActiveRoom(): Promise<ActiveRoomInfo | null> {
  try {
    const res = await fetch(getApiUrl(`${BASE_PATH}/api/my-active-room`), {
      credentials: 'include',
      headers: authHeaders(),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { hasActiveRoom: boolean; room: ActiveRoomInfo | null };
    if (data.hasActiveRoom && data.room) {
      saveActiveRoomCode(data.room.roomCode);
      return data.room;
    }
  } catch {
    // Network fallback
  }
  return null;
}

/**
 * Verifies session identity:
 * - In local APK (https://localhost/trukings/): opens immediately with device/linked identity
 *   matching ChronoTask architecture and syncs with Render/Firestore without blocking on Kings Hub.
 * - On Kings Hub Web (kings.qzz.io): reads delegated session from /api/auth/verify.
 */
export async function verifySession(): Promise<{
  user: KingsUser;
  profile: PartnerProfile;
}> {
  if (isLocalApkEnvironment()) {
    const { clientId, clientName } = getOrCreateClientIdentity();
    const linked = getLinkedEmail();
    const localUser: KingsUser = {
      id: clientId,
      email: linked || `${clientId}@local.preview`,
      name: clientName || (linked ? linked.split('@')[0] : 'Jugador'),
      role: 'member',
      isPremium: true,
    };
    verifiedSessionUser = localUser;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3800);
      const meRes = await fetch(getApiUrl(`${BASE_PATH}/api/me`), {
        method: 'GET',
        credentials: 'include',
        headers: authHeaders(),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (meRes.ok) {
        const meData = (await meRes.json()) as { user: KingsUser; profile: PartnerProfile };
        if (meData?.user) {
          verifiedSessionUser = meData.user;
          return { user: meData.user, profile: meData.profile };
        }
      }
    } catch {
      // Render might be waking up from sleep; ping health quietly and open lobby immediately
      fetch(getApiUrl('/health'), { mode: 'cors' }).catch(() => {});
    }

    return {
      user: localUser,
      profile: buildLocalFallbackProfile(localUser),
    };
  }

  let verifiedUser: KingsUser | null = null;
  try {
    const res = await fetch('/api/auth/verify', {
      method: 'GET',
      credentials: 'include',
      headers: authHeaders(),
    });
    if (res.ok) {
      const data = (await res.json()) as { authenticated?: boolean; user?: KingsUser };
      if (data?.user) {
        verifiedUser = {
          ...data.user,
          name: data.user.name || data.user.email?.split('@')[0] || 'Jugador',
          isPremium: true, // All active Kings Hub users are premium
        };
        verifiedSessionUser = verifiedUser;
      }
    }
  } catch {
    // Fallback to local app endpoint
  }

  const meRes = await fetch(getApiUrl(`${BASE_PATH}/api/me`), {
    method: 'GET',
    credentials: 'include',
    headers: authHeaders(),
  });
  const meData = (await meRes.json()) as { user: KingsUser; profile: PartnerProfile };
  if (!verifiedUser && meData?.user) {
    verifiedSessionUser = meData.user;
  }

  return {
    user: verifiedUser || meData.user,
    profile: meData.profile,
  };
}

export async function fetchPartnerProfile(): Promise<PartnerProfile> {
  const res = await fetch(getApiUrl(`${BASE_PATH}/api/profile`), {
    credentials: 'include',
    headers: authHeaders(),
  });
  const data = (await res.json()) as { profile: PartnerProfile };
  return data.profile;
}

export async function hydrateServerProfileApi(
  profile: PartnerProfile
): Promise<PartnerProfile | null> {
  try {
    const res = await fetch(getApiUrl(`${BASE_PATH}/api/profile/hydrate`), {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders(),
      body: JSON.stringify({ profile }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { profile?: PartnerProfile };
    return data.profile || null;
  } catch {
    return null;
  }
}

export async function updateProfileDisplayNameApi(
  name: string
): Promise<{ profile: PartnerProfile; user: KingsUser }> {
  const clean = name.trim().slice(0, 22);
  setLocalPlayerName(clean);
  const res = await fetch(getApiUrl(`${BASE_PATH}/api/profile/name`), {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(),
    body: JSON.stringify({ name: clean }),
  });
  if (!res.ok) {
    throw new Error('No se pudo guardar el nombre en el perfil.');
  }
  const data = (await res.json()) as { profile: PartnerProfile; user: KingsUser };
  if (data.user) {
    verifiedSessionUser = data.user;
  }
  return data;
}

export async function logoutSession(): Promise<void> {
  try {
    await fetch(getApiUrl(`${BASE_PATH}/api/auth/logout`), {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders(),
    });
  } catch {
    // Ignore network failures during logout
  }
  if (typeof window !== 'undefined') {
    window.TruKingsAndroidAuthToken = undefined;
    verifiedSessionUser = null;
    try {
      window.TruKingsNative?.signOut?.();
    } catch {
      // Ignore outside APK
    }
  }
}

export async function resetPartnerProfileApi(): Promise<PartnerProfile> {
  const res = await fetch(getApiUrl(`${BASE_PATH}/api/profile/reset`), {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(),
  });
  const data = (await res.json()) as { profile: PartnerProfile };
  return data.profile;
}

export async function fetchOpenRooms(): Promise<RoomSummary[]> {
  const res = await fetch(getApiUrl(`${BASE_PATH}/api/rooms`), {
    credentials: 'include',
    headers: authHeaders(),
  });
  const data = (await res.json()) as { rooms: RoomSummary[] };
  return data.rooms || [];
}

export async function createGameRoom(options: {
  mode: GameMode;
  fillWithBots: boolean;
  autoStart: boolean;
}): Promise<TrucoGameState> {
  const res = await fetch(getApiUrl(`${BASE_PATH}/api/rooms`), {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(),
    body: JSON.stringify(options),
  });
  const data = (await res.json()) as { state: TrucoGameState };
  return data.state;
}

export async function leaveGameRoom(roomId: string): Promise<void> {
  try {
    await fetch(getApiUrl(`${BASE_PATH}/api/rooms/${encodeURIComponent(roomId)}/leave`), {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders(),
      keepalive: true,
    });
  } catch {
    // Ignore transient network errors during leave
  }
}

export function getWebSocketHost(forceDirect = false): string {
  if (typeof window === 'undefined') return DIRECT_RENDER_HOST;
  if (forceDirect || isLocalApkEnvironment()) return DIRECT_RENDER_HOST;

  const currentHost = window.location.host;
  // When accessed via Kings Hub (kings.qzz.io), the reverse proxy does not support WebSocket upgrading
  // and returns HTTP 502 Bad Gateway. Directly connect to the TruKings Render backend WebSocket service.
  if (currentHost.includes('kings.qzz.io')) {
    return DIRECT_RENDER_HOST;
  }
  return currentHost;
}

export function buildRoomWebSocketUrl(roomIdOrCode: string, forceDirect = false): string {
  const host = getWebSocketHost(forceDirect);
  const proto =
    typeof window !== 'undefined' &&
    window.location.protocol === 'http:' &&
    host.includes('localhost')
      ? 'ws:'
      : 'wss:';
  const { clientId, clientName } = getOrCreateClientIdentity();
  const params = new URLSearchParams({
    roomId: roomIdOrCode,
    clientId,
    clientName,
  });
  const linked = getLinkedEmail();
  if (linked) {
    params.set('clientEmail', linked);
  }
  return `${proto}//${host}${BASE_PATH}/ws?${params.toString()}`;
}

export function buildLobbyWebSocketUrl(forceDirect = false): string {
  const host = getWebSocketHost(forceDirect);
  const proto =
    typeof window !== 'undefined' &&
    window.location.protocol === 'http:' &&
    host.includes('localhost')
      ? 'ws:'
      : 'wss:';
  const { clientId, clientName } = getOrCreateClientIdentity();
  const params = new URLSearchParams({
    lobby: '1',
    clientId,
    clientName,
  });
  const linked = getLinkedEmail();
  if (linked) {
    params.set('clientEmail', linked);
  }
  return `${proto}//${host}${BASE_PATH}/ws?${params.toString()}`;
}

