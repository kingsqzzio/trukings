import type {
  GameMode,
  KingsUser,
  PartnerProfile,
  RoomSummary,
  TrucoGameState,
} from '../shared/trucoTypes';

declare global {
  interface Window {
    TruKingsAndroidAuthToken?: string;
    TruKingsNative?: {
      getGoogleIdToken?: () => string | null;
      signOut?: () => void;
      checkForUpdates?: () => void;
      getAppVersion?: () => string;
    };
  }
}

export const BASE_PATH = '/trukings';

let verifiedSessionUser: KingsUser | null = null;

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
  const clientName =
    localStorage.getItem('trukings_client_name') ||
    sessionStorage.getItem('trukings_client_name') ||
    'Jugador';
  return { clientId, clientName };
}

export function setLocalPlayerName(name: string) {
  if (typeof window !== 'undefined' && name.trim()) {
    const clean = name.trim().slice(0, 22);
    localStorage.setItem('trukings_client_name', clean);
    sessionStorage.setItem('trukings_client_name', clean);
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

import { getLinkedEmail } from './firebase';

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
    const res = await fetch(`${BASE_PATH}/api/my-active-room`, {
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
 * Verifies authentication via Android Google ID Token exchange (if running inside APK),
 * Kings Hub's global /api/auth/verify (credentials: 'include'), or /trukings/api/me fallback.
 */
export async function verifySession(): Promise<{
  user: KingsUser;
  profile: PartnerProfile;
}> {
  const nativeToken = getNativeGoogleIdToken();
  if (nativeToken) {
    try {
      const gRes = await fetch(`${BASE_PATH}/api/auth/google`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${nativeToken}`,
        },
      });
      if (gRes.ok) {
        const gData = (await gRes.json()) as {
          authenticated?: boolean;
          user?: KingsUser;
          profile?: PartnerProfile;
        };
        if (gData.user && gData.profile) {
          verifiedSessionUser = {
            ...gData.user,
            isPremium: true,
          };
          return {
            user: verifiedSessionUser,
            profile: gData.profile,
          };
        }
      }
    } catch {
      // Fallback below
    }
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

  const meRes = await fetch(`${BASE_PATH}/api/me`, {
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
  const res = await fetch(`${BASE_PATH}/api/profile`, {
    credentials: 'include',
    headers: authHeaders(),
  });
  const data = (await res.json()) as { profile: PartnerProfile };
  return data.profile;
}

export async function updateProfileDisplayNameApi(
  name: string
): Promise<{ profile: PartnerProfile; user: KingsUser }> {
  const clean = name.trim().slice(0, 22);
  setLocalPlayerName(clean);
  const res = await fetch(`${BASE_PATH}/api/profile/name`, {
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
    await fetch(`${BASE_PATH}/api/auth/logout`, {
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
  const res = await fetch(`${BASE_PATH}/api/profile/reset`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(),
  });
  const data = (await res.json()) as { profile: PartnerProfile };
  return data.profile;
}

export async function fetchOpenRooms(): Promise<RoomSummary[]> {
  const res = await fetch(`${BASE_PATH}/api/rooms`, {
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
  const res = await fetch(`${BASE_PATH}/api/rooms`, {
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
    await fetch(`${BASE_PATH}/api/rooms/${encodeURIComponent(roomId)}/leave`, {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders(),
      keepalive: true,
    });
  } catch {
    // Ignore transient network errors during leave
  }
}

export const DIRECT_RENDER_HOST = 'trukings.onrender.com';

export function getWebSocketHost(forceDirect = false): string {
  if (typeof window === 'undefined') return DIRECT_RENDER_HOST;
  if (forceDirect) return DIRECT_RENDER_HOST;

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

