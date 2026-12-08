import type {
  GameMode,
  KingsUser,
  PartnerProfile,
  RoomSummary,
  TrucoGameState,
} from '../shared/trucoTypes';

export const BASE_PATH = '/trukings';

let verifiedSessionUser: KingsUser | null = null;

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

function authHeaders(): Record<string, string> {
  const { clientId, clientName } = getOrCreateClientIdentity();
  return {
    'Content-Type': 'application/json',
    'x-client-id': clientId,
    'x-client-name': clientName,
  };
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
 * Verifies authentication via Kings Hub's global /api/auth/verify (credentials: 'include'),
 * falling back seamlessly to /trukings/api/me when running in standalone preview.
 */
export async function verifySession(): Promise<{
  user: KingsUser;
  profile: PartnerProfile;
}> {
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

export function buildRoomWebSocketUrl(roomIdOrCode: string): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const { clientId, clientName } = getOrCreateClientIdentity();
  const params = new URLSearchParams({
    roomId: roomIdOrCode,
    clientId,
    clientName,
  });
  return `${proto}//${window.location.host}${BASE_PATH}/ws?${params.toString()}`;
}

export function buildLobbyWebSocketUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const { clientId, clientName } = getOrCreateClientIdentity();
  const params = new URLSearchParams({
    lobby: '1',
    clientId,
    clientName,
  });
  return `${proto}//${window.location.host}${BASE_PATH}/ws?${params.toString()}`;
}
