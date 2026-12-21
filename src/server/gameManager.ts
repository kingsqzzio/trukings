import { WebSocket } from 'ws';
import {
  calculateEnvido,
  calculateFaltaPoints,
  calculateFlorPoints,
  createSpanishDeck,
  formatCardName,
  getBestEnvidoCards,
  getCardPower,
  getLastTeamPlayerInOrder,
  getNextSeat,
  getPartnerSeat,
  getPlayedCardPower,
  getSeatOrderFromMano,
  getTeamForSeat,
  hasFlor,
  hasFlorReservada,
  resolveBazaWinner,
  resolveTrucoHandWinner,
  shuffleDeck,
} from '../shared/trucoEngine.ts';
import type {
  Card,
  EnvidoQueryAnswer,
  GameMode,
  HandResultSummary,
  JuegoQueryAnswer,
  KingsUser,
  PendingPrivo,
  PlayedCard,
  PlayerAction,
  PlayerSeat,
  QueryType,
  RevealedEnviteEntry,
  RoomSummary,
  TeamId,
  TrucoGameState,
  TrucoLevel,
} from '../shared/trucoTypes.ts';
import {
  createEmptyTelemetry,
  decideBotAction,
  type HandTelemetry,
  updateProfileFromHand,
} from './botAI.ts';
import { pickUniqueBotPersonalities } from './botPersonalities.ts';
import { getPartnerProfile, savePartnerProfile } from './profileStore.ts';

interface InternalRoom {
  state: TrucoGameState;
  savedPendingTruco: TrucoGameState['pendingTruco'];
  savedPendingPrivo: PendingPrivo | null;
  handPointsAwarded: Array<{ team: TeamId; label: string; points: number }>;
  telemetry: HandTelemetry;
  clients: Map<string, Set<WebSocket>>;
  botTimer: NodeJS.Timeout | null;
  peekTimer: NodeJS.Timeout | null;
  handFinishTimer: NodeJS.Timeout | null;
  matchEndCleanupTimer: NodeJS.Timeout | null;
  queryWaitUntil: number;
  lastCantoAt: number;
  partnerHoldUntil: [number, number];
}

const rooms = new Map<string, InternalRoom>();

function makeId(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function createInitialSeats(mode: GameMode, host: KingsUser, fillWithBots: boolean): PlayerSeat[] {
  const count = mode === '1v1' ? 2 : 4;
  const seats: PlayerSeat[] = [];
  const botPicks = fillWithBots ? pickUniqueBotPersonalities(count - 1) : [];

  for (let i = 0; i < count; i++) {
    const team = getTeamForSeat(i);
    if (i === 0) {
      seats.push({
        seat: 0,
        team,
        id: host.id,
        name: host.name,
        isBot: false,
        connected: true,
        hand: [],
        playedCards: [],
        peekedPartnerCard: null,
        hasFlor: false,
        florState: 'none',
        declaredALey: false,
        leyEnvidoAmount: 0,
        leyEnvidoIsFalta: false,
        envidoPoints: 0,
        florPoints: 0,
        folded: false,
      });
    } else if (fillWithBots) {
      const persona = botPicks[i - 1];
      seats.push({
        seat: i,
        team,
        id: `bot_${i}_${makeId('b')}`,
        name: persona.name,
        isBot: true,
        botPersonalityId: persona.id,
        botArchetype: persona.archetype,
        connected: true,
        hand: [],
        playedCards: [],
        peekedPartnerCard: null,
        hasFlor: false,
        florState: 'none',
        declaredALey: false,
        leyEnvidoAmount: 0,
        leyEnvidoIsFalta: false,
        envidoPoints: 0,
        florPoints: 0,
        folded: false,
      });
    } else {
      seats.push({
        seat: i,
        team,
        id: '',
        name: `Asiento ${i + 1} (Libre)`,
        isBot: false,
        connected: false,
        hand: [],
        playedCards: [],
        peekedPartnerCard: null,
        hasFlor: false,
        florState: 'none',
        declaredALey: false,
        leyEnvidoAmount: 0,
        leyEnvidoIsFalta: false,
        envidoPoints: 0,
        florPoints: 0,
        folded: false,
      });
    }
  }
  return seats;
}

export function createRoom(
  mode: GameMode,
  host: KingsUser,
  fillWithBots: boolean,
  autoStart: boolean
): TrucoGameState {
  const roomId = makeId('room');
  const roomCode = makeRoomCode();
  const seats = createInitialSeats(mode, host, fillWithBots);

  const state: TrucoGameState = {
    roomId,
    roomCode,
    mode,
    phase: 'LOBBY',
    hostUserId: host.id,
    scores: [0, 0],
    dealerSeat: 0,
    manoSeat: 1 % seats.length,
    turnSeat: 1 % seats.length,
    bazaIndex: 0,
    bazaWinners: [],
    currentBazaCards: [],
    allBazasCards: [[], [], []],
    vira: null,
    deckRemaining: 40,
    seats,
    envidoResolved: false,
    envidoDisputedByPartnerOnly: seats.map(() => false),
    pendingEnvido: null,
    acceptedEnvido: null,
    florResolved: false,
    pendingFlor: null,
    acceptedFlor: null,
    trucoLevel: 0,
    trucoOwnerTeam: null,
    pendingTruco: null,
    pendingBaza2TapadaResolution: false,
    pendingPrivo: null,
    activeQuery: null,
    vengoResolvedBaza: -1,
    teamDirectives: [null, null],
    partnerHoldTeams: [false, false],
    bubbles: [],
    logs: [],
    handSummary: null,
    handReviewUntil: null,
    matchWinnerTeam: null,
    handNumber: 0,
    peekReadySeats: [],
  };

  const room: InternalRoom = {
    state,
    savedPendingTruco: null,
    savedPendingPrivo: null,
    handPointsAwarded: [],
    telemetry: createEmptyTelemetry(),
    clients: new Map(),
    botTimer: null,
    peekTimer: null,
    handFinishTimer: null,
    matchEndCleanupTimer: null,
    queryWaitUntil: 0,
    lastCantoAt: 0,
    partnerHoldUntil: [0, 0],
  };

  rooms.set(roomId, room);

  if (autoStart && seats.every((s) => s.id !== '')) {
    startNewHand(room);
  }
  broadcastLobbyRooms();

  return sanitizeStateForUser(state, host.id);
}

const lobbyClients = new Set<WebSocket>();

export function attachLobbySocket(ws: WebSocket) {
  lobbyClients.add(ws);
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'rooms_update', rooms: listOpenRooms() }));
  }
}

export function detachLobbySocket(ws: WebSocket) {
  lobbyClients.delete(ws);
}

export function broadcastLobbyRooms() {
  if (lobbyClients.size === 0) return;
  const payload = JSON.stringify({ type: 'rooms_update', rooms: listOpenRooms() });
  for (const ws of lobbyClients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

export function listOpenRooms(forUserId?: string): RoomSummary[] {
  const list: RoomSummary[] = [];
  for (const { state } of rooms.values()) {
    if (state.phase === 'MATCH_END') continue;
    const humanCount = state.seats.filter((s) => s.id !== '' && !s.isBot).length;
    const botCount = state.seats.filter((s) => s.isBot).length;
    const hasOpenSeat = state.seats.some((s) => s.id === '');
    const isUserSeated = forUserId ? state.seats.some((s) => s.id === forUserId) : false;

    // Show rooms with open human seats, active lobby, or if user is currently seated in an active match
    if (state.phase === 'LOBBY' || hasOpenSeat || isUserSeated) {
      list.push({
        roomId: state.roomId,
        roomCode: state.roomCode,
        mode: state.mode,
        phase: state.phase,
        hostName: state.seats[0]?.name || 'Anfitrión',
        humanCount,
        botCount,
        maxSeats: state.seats.length,
        scores: state.scores,
      });
    }
  }
  return list;
}

export function findActiveRoomForUser(userId: string): {
  roomId: string;
  roomCode: string;
  mode: GameMode;
  scores: [number, number];
  mySeat: number;
  myTeam: number;
  phase: string;
} | null {
  for (const room of rooms.values()) {
    const { state } = room;
    // Room is preserved until 24 points
    if (state.phase !== 'MATCH_END' && state.scores[0] < 24 && state.scores[1] < 24) {
      const seat = state.seats.find((s) => s.id === userId);
      if (seat) {
        return {
          roomId: state.roomId,
          roomCode: state.roomCode,
          mode: state.mode,
          scores: state.scores,
          mySeat: seat.seat,
          myTeam: seat.team,
          phase: state.phase,
        };
      }
    }
  }
  return null;
}

export function findRoomByCodeOrId(codeOrId: string): InternalRoom | undefined {
  const direct = rooms.get(codeOrId);
  if (direct) return direct;
  const upper = codeOrId.trim().toUpperCase();
  for (const room of rooms.values()) {
    if (room.state.roomCode === upper) return room;
  }
  return undefined;
}


export function expireRoom(
  room: InternalRoom,
  reason: string,
  excludeUserId?: string
) {
  if (!rooms.has(room.state.roomId)) return;
  clearRoomTimers(room);

  const payload = JSON.stringify({ type: 'room_expired', reason });
  for (const [userId, sockets] of room.clients.entries()) {
    for (const ws of sockets) {
      if (userId !== excludeUserId && ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
      try {
        ws.close();
      } catch {
        // Ignore socket close error
      }
    }
  }
  room.clients.clear();
  rooms.delete(room.state.roomId);
  broadcastLobbyRooms();
}

export function attachSocket(roomId: string, user: KingsUser, ws: WebSocket): InternalRoom | null {
  const room = findRoomByCodeOrId(roomId);
  if (!room) return null;

  // Unseat user from any other lobby rooms where they were seated
  for (const [otherId, otherRoom] of rooms.entries()) {
    if (otherId !== room.state.roomId && otherRoom.state.phase === 'LOBBY') {
      const otherSeat = otherRoom.state.seats.find((s) => s.id === user.id);
      if (otherSeat) {
        otherSeat.id = '';
        otherSeat.name = `Asiento ${otherSeat.seat + 1} (Libre)`;
        otherSeat.isBot = false;
        otherSeat.botPersonalityId = undefined;
        otherSeat.botArchetype = undefined;
        otherSeat.connected = false;
        broadcastRoom(otherRoom);
      }
    }
  }

  const existingSeat = room.state.seats.find((s) => s.id === user.id);
  // Once match is finished, do not allow external players to join an expired/ended table
  if (room.state.phase === 'MATCH_END' && !existingSeat) {
    return null;
  }

  if (!room.clients.has(user.id)) {
    room.clients.set(user.id, new Set());
  }
  room.clients.get(user.id)!.add(ws);

  // Mark connected if already seated (unseated guests choose their team via join_team in UI)
  if (existingSeat) {
    existingSeat.connected = true;
    if (user.name && existingSeat.name !== user.name) {
      existingSeat.name = user.name;
    }
  }

  broadcastRoom(room);
  broadcastLobbyRooms();
  return room;
}

export function detachSocket(roomId: string, userId: string, ws: WebSocket) {
  const room = rooms.get(roomId);
  if (!room) return;
  const set = room.clients.get(userId);
  if (set) {
    set.delete(ws);
    if (set.size === 0) {
      room.clients.delete(userId);
      const seat = room.state.seats.find((s) => s.id === userId);
      if (seat && !seat.isBot) {
        seat.connected = false;
      }

      // Refresh/network drop NEVER expires an active or waiting room;
      // only expire if the game has already finished (MATCH_END) and no humans remain connected.
      if (room.state.phase === 'MATCH_END' && room.clients.size === 0) {
        expireRoom(room, 'Partida finalizada');
        return;
      }

      broadcastRoom(room);
      broadcastLobbyRooms();
    }
  }
}

export function leaveRoom(
  roomId: string,
  user: KingsUser
): { expired: boolean; error?: string } {
  const room = findRoomByCodeOrId(roomId);
  if (!room) return { expired: true };

  const { state } = room;
  const seat = state.seats.find((s) => s.id === user.id);

  // Unseated visitor leaving does not expire other players' table
  if (!seat) {
    const sockets = room.clients.get(user.id);
    if (sockets) {
      for (const ws of sockets) {
        try {
          ws.close();
        } catch {
          // Ignore
        }
      }
      room.clients.delete(user.id);
    }
    return { expired: false };
  }

  // If game already finished (MATCH_END), clean up when players leave
  if (state.phase === 'MATCH_END') {
    const sockets = room.clients.get(user.id);
    if (sockets) {
      for (const ws of sockets) {
        try {
          ws.close();
        } catch {
          // Ignore
        }
      }
      room.clients.delete(user.id);
    }
    seat.connected = false;
    if (room.clients.size === 0) {
      expireRoom(room, 'Partida finalizada', user.id);
      return { expired: true };
    }
    return { expired: false };
  }

  const otherHumans = state.seats.filter(
    (s) => s.seat !== seat.seat && !s.isBot && s.id !== ''
  );

  const closeUserSockets = (targetUserId: string) => {
    const sockets = room.clients.get(targetUserId);
    if (sockets) {
      for (const ws of sockets) {
        try {
          ws.close();
        } catch {
          // Ignore
        }
      }
      room.clients.delete(targetUserId);
    }
  };

  // In waiting room (LOBBY): if no other humans left, expire room; otherwise free seat & transfer host if needed
  if (state.phase === 'LOBBY') {
    if (otherHumans.length === 0) {
      expireRoom(room, `${seat.name} cerró la mesa`, user.id);
      return { expired: true };
    }

    closeUserSockets(user.id);
    const departingName = seat.name;
    seat.id = '';
    seat.name = `Asiento ${seat.seat + 1} (Libre)`;
    seat.isBot = false;
    seat.botPersonalityId = undefined;
    seat.botArchetype = undefined;
    seat.connected = false;

    if (user.id === state.hostUserId) {
      state.hostUserId = otherHumans[0].id;
      addLog(
        room,
        `${departingName} salió de la sala. ${otherHumans[0].name} es ahora el creador de la mesa.`
      );
    } else {
      addLog(room, `${departingName} salió de la sala.`);
    }
    broadcastRoom(room);
    broadcastLobbyRooms();
    return { expired: false };
  }

  // Active match (DEALING_PEEK / PLAYING / HAND_REVIEW / HAND_END):
  // If no other humans remain, expire the room; if other humans remain, replace with a bot so the table continues & stays open
  if (otherHumans.length === 0) {
    expireRoom(room, `${seat.name} abandonó la partida`, user.id);
    return { expired: true };
  }

  closeUserSockets(user.id);
  const departingName = seat.name;
  const usedIds = state.seats
    .filter((s) => s.seat !== seat.seat)
    .map((s) => s.botPersonalityId)
    .filter((v): v is string => Boolean(v));
  const persona = pickUniqueBotPersonalities(1, usedIds)[0];

  seat.id = `bot_${seat.seat}_${makeId('b')}`;
  seat.name = persona.name;
  seat.isBot = true;
  seat.botPersonalityId = persona.id;
  seat.botArchetype = persona.archetype;
  seat.connected = true;

  if (user.id === state.hostUserId) {
    state.hostUserId = otherHumans[0].id;
  }
  if (
    state.activeQuery &&
    (state.activeQuery.fromSeat === seat.seat || state.activeQuery.toSeat === seat.seat)
  ) {
    state.activeQuery = null;
  }

  addLog(
    room,
    `${departingName} abandonó la partida; entra ${persona.name} (puesto disponible para otro jugador).`,
    seat.team
  );
  broadcastRoom(room);
  broadcastLobbyRooms();
  scheduleBotIfNeeded(room);
  return { expired: false };
}

function addLog(
  room: InternalRoom,
  text: string,
  team?: TeamId,
  privateForTeam?: TeamId,
  publicText?: string
) {
  room.state.logs = [
    ...room.state.logs.slice(-28),
    { id: makeId('log'), text, team, timestamp: Date.now(), privateForTeam, publicText },
  ];
}

function addBubble(
  room: InternalRoom,
  seat: number,
  text: string,
  kind: 'canto' | 'query' | 'reply' | 'system' = 'canto',
  privateForTeam?: TeamId,
  publicText?: string
) {
  const playerName = room.state.seats[seat]?.name || `Jugador ${seat + 1}`;
  const now = Date.now();
  if (kind === 'canto' || kind === 'query' || kind === 'reply') {
    room.lastCantoAt = now;
  }
  // Keep only recent bubbles (last 6)
  room.state.bubbles = [
    ...room.state.bubbles.filter((b) => b.seat !== seat && now - b.timestamp < 9000),
    { seat, playerName, text, kind, timestamp: now, privateForTeam, publicText },
  ];
}

function awardPoints(
  room: InternalRoom,
  team: TeamId,
  points: number,
  label: string
): boolean {
  if (points <= 0) return false;
  room.state.scores[team] = Math.min(24, room.state.scores[team] + points);
  room.handPointsAwarded.push({ team, label, points });
  addLog(
    room,
    `Equipo ${team === 0 ? 'Nosotros' : 'Ellos'} suma +${points} pts (${label}) → ${room.state.scores[team]}/24`,
    team
  );

  if (room.state.scores[team] >= 24) {
    finishMatch(room, team);
    return true;
  }
  return false;
}

function finishMatch(room: InternalRoom, winnerTeam: TeamId) {
  clearRoomTimers(room);
  room.state.phase = 'MATCH_END';
  room.state.matchWinnerTeam = winnerTeam;

  // Update overall and mode-specific (1v1 / 2v2) match statistics in PartnerProfile
  for (const seat of room.state.seats) {
    if (!seat.isBot && seat.id) {
      const profile = getPartnerProfile(seat.id, '');
      const won = seat.team === winnerTeam;
      profile.matches_played += 1;
      if (won) {
        profile.matches_won += 1;
      } else {
        profile.matches_lost = (profile.matches_lost || 0) + 1;
      }

      if (room.state.mode === '1v1') {
        const prev1 = profile.stats_1v1 || { played: 0, won: 0, lost: 0 };
        profile.stats_1v1 = {
          played: prev1.played + 1,
          won: prev1.won + (won ? 1 : 0),
          lost: prev1.lost + (won ? 0 : 1),
        };
      } else {
        const prev2 = profile.stats_2v2 || { played: 0, won: 0, lost: 0 };
        profile.stats_2v2 = {
          played: prev2.played + 1,
          won: prev2.won + (won ? 1 : 0),
          lost: prev2.lost + (won ? 0 : 1),
        };
      }

      savePartnerProfile(profile);
    }
  }

  // Expire finished table automatically after players view the summary (canceled if rematch is started)
  room.matchEndCleanupTimer = setTimeout(() => {
    if (room.state.phase === 'MATCH_END') {
      expireRoom(room, 'Partida finalizada');
    }
  }, 120_000);
}

function clearRoomTimers(room: InternalRoom) {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  if (room.peekTimer) {
    clearTimeout(room.peekTimer);
    room.peekTimer = null;
  }
  if (room.handFinishTimer) {
    clearTimeout(room.handFinishTimer);
    room.handFinishTimer = null;
  }
  if (room.matchEndCleanupTimer) {
    clearTimeout(room.matchEndCleanupTimer);
    room.matchEndCleanupTimer = null;
  }
}

function startNewHand(room: InternalRoom) {
  clearRoomTimers(room);
  const { state } = room;
  const totalSeats = state.seats.length;

  state.handNumber += 1;
  if (state.handNumber > 1) {
    state.dealerSeat = getNextSeat(state.dealerSeat, totalSeats);
  }
  state.manoSeat = getNextSeat(state.dealerSeat, totalSeats);
  state.turnSeat = state.manoSeat;
  state.bazaIndex = 0;
  state.bazaWinners = [];
  state.currentBazaCards = [];
  state.allBazasCards = [[], [], []];
  state.envidoResolved = false;
  state.envidoDisputedByPartnerOnly = state.seats.map(() => false);
  state.pendingEnvido = null;
  state.acceptedEnvido = null;
  state.florResolved = false;
  state.pendingFlor = null;
  state.acceptedFlor = null;
  state.trucoLevel = 0;
  state.trucoOwnerTeam = null;
  state.pendingTruco = null;
  state.pendingBaza2TapadaResolution = false;
  state.pendingPrivo = null;
  state.activeQuery = null;
  state.vengoResolvedBaza = -1;
  state.teamDirectives = [null, null];
  state.partnerHoldTeams = [false, false];
  state.bubbles = [];
  state.handSummary = null;
  state.handReviewUntil = null;
  state.peekReadySeats = [];

  room.savedPendingTruco = null;
  room.savedPendingPrivo = null;
  room.handPointsAwarded = [];
  room.telemetry = createEmptyTelemetry();
  room.queryWaitUntil = 0;
  room.lastCantoAt = 0;
  room.partnerHoldUntil = [0, 0];

  const deck = shuffleDeck(createSpanishDeck());
  let cursor = 0;

  for (const seat of state.seats) {
    seat.hand = [deck[cursor++], deck[cursor++], deck[cursor++]];
    seat.playedCards = [];
    seat.folded = false;
    seat.peekedPartnerCard = null;
    seat.declaredALey = false;
    seat.leyEnvidoAmount = 0;
    seat.leyEnvidoIsFalta = false;
  }

  state.vira = deck[cursor++];
  state.deckRemaining = deck.length - cursor;

  // Compute Envido, Flor, Flor Reservada, and 2v2 partner first-card peek
  for (const seat of state.seats) {
    seat.envidoPoints = calculateEnvido(seat.hand, state.vira);
    seat.hasFlor = hasFlor(seat.hand, state.vira);
    seat.hasFlorReservada = hasFlorReservada(seat.hand, state.vira);
    seat.florPoints = seat.hasFlor ? calculateFlorPoints(seat.hand, state.vira) : 0;
    seat.florState = seat.hasFlor ? 'available' : 'none';

    if (!seat.isBot && seat.hasFlor) {
      room.telemetry.humanHadFlor = true;
    }
  }

  // 2v2 mechanic: "Ver la primera carta que le cae al compañero"
  if (state.mode === '2v2') {
    for (let i = 0; i < totalSeats; i++) {
      const partnerIdx = getPartnerSeat(i, totalSeats);
      if (partnerIdx !== null) {
        state.seats[i].peekedPartnerCard = state.seats[partnerIdx].hand[0];
      }
    }
  }

  addLog(
    room,
    `Mano #${state.handNumber} — Vira: ${state.vira.rank} de ${state.vira.suit}. Mano: ${state.seats[state.manoSeat].name}.`
  );

  if (state.mode === '2v2') {
    state.phase = 'DEALING_PEEK';
    // Auto-advance peek phase after 3.2s so players never get stuck
    room.peekTimer = setTimeout(() => {
      if (room.state.phase === 'DEALING_PEEK') {
        room.state.phase = 'PLAYING';
        broadcastRoom(room);
        scheduleBotIfNeeded(room);
      }
    }, 3200);
  } else {
    state.phase = 'PLAYING';
  }

  broadcastRoom(room);
  scheduleBotIfNeeded(room);
}

function getTrucoDeclinePoints(level: TrucoLevel): number {
  if (level === 1) return 1;
  if (level === 2) return 3;
  if (level === 3) return 6;
  if (level === 4) return 9;
  return 1;
}

function getTrucoAcceptPoints(level: TrucoLevel, scores: [number, number]): number {
  if (level === 0) return 1;
  if (level === 1) return 3;
  if (level === 2) return 6;
  if (level === 3) return 9;
  // Vale Juego / Partido -> enough to reach 24
  return Math.max(1, 24 - Math.min(scores[0], scores[1]));
}

function getTrucoLabel(level: TrucoLevel): string {
  if (level === 1) return 'Truco';
  if (level === 2) return 'Retruco';
  if (level === 3) return 'Vale Nueve';
  if (level === 4) return 'La Falta';
  return 'Truco';
}

/**
 * Resolves all accepted Envido & Flor bets at the END of the hand.
 * Order: Flor beats Envido unless both teams have Flor, in which case their Flor envites (florPoints)
 * compete and the higher Flor wins the combined Flor + accepted Envido stakes.
 * Returns true if the match hit 24 points during Envido/Flor scoring.
 */
function resolveDeferredEnvitesAtHandEnd(room: InternalRoom): {
  matchEnded: boolean;
  revealedEnvites: RevealedEnviteEntry[];
} {
  const { state } = room;
  const order = getSeatOrderFromMano(state.manoSeat, state.seats.length);

  // Determine teams with valid active Flor:
  // - Regular Flor: must be sung (sung_entrada/sung_ley) or hidden_for_ley during Baza 1.
  // - Flor Reservada (Perico + Perica): ALWAYS counts even if player went A Ley or never sang Flor!
  const activeFlorSeats = state.seats.filter(
    (s) =>
      s.hasFlor &&
      (s.florState === 'sung_entrada' ||
        s.florState === 'sung_ley' ||
        (state.bazaIndex === 0 &&
          s.florState === 'hidden_for_ley' &&
          s.seat !== state.dealerSeat) ||
        (Boolean(s.hasFlorReservada) && !s.folded && s.florState !== 'settled'))
  );
  const team0FlorSeats = activeFlorSeats.filter((s) => s.team === 0);
  const team1FlorSeats = activeFlorSeats.filter((s) => s.team === 1);
  const team0HasFlor = team0FlorSeats.length > 0;
  const team1HasFlor = team1FlorSeats.length > 0;

  if (team0HasFlor || team1HasFlor) {
    const buildFlorEntry = (s: PlayerSeat, points: number, isWinner: boolean): RevealedEnviteEntry => ({
      kind: 'flor',
      seat: s.seat,
      name: s.name,
      team: s.team,
      points,
      cards: [...s.playedCards.map((p) => p.card), ...s.hand],
      isWinner,
    });

    if (team0HasFlor && team1HasFlor) {
      // Both teams have Flor -> Mano's team presents best Flor first; higher Flor wins and ALL Flores of winning team are paid!
      let best0 = -1;
      let bestSeat0 = team0FlorSeats[0].seat;
      let best1 = -1;
      let bestSeat1 = team1FlorSeats[0].seat;

      for (const seatIdx of order) {
        const s = state.seats[seatIdx];
        if (!activeFlorSeats.some((a) => a.seat === seatIdx)) continue;
        if (s.team === 0 && s.florPoints > best0) {
          best0 = s.florPoints;
          bestSeat0 = seatIdx;
        }
        if (s.team === 1 && s.florPoints > best1) {
          best1 = s.florPoints;
          bestSeat1 = seatIdx;
        }
      }

      const firstTeam = getTeamForSeat(state.manoSeat);
      const secondTeam = (firstTeam === 0 ? 1 : 0) as TeamId;
      const firstSeat = firstTeam === 0 ? state.seats[bestSeat0] : state.seats[bestSeat1];
      const secondSeat = secondTeam === 0 ? state.seats[bestSeat0] : state.seats[bestSeat1];
      const firstScore = firstTeam === 0 ? best0 : best1;
      const secondScore = secondTeam === 0 ? best0 : best1;
      const secondBeatFirst = secondScore > firstScore;
      const winnerTeam = secondBeatFirst ? secondTeam : firstTeam;
      const bestFlor = secondBeatFirst ? secondScore : firstScore;
      const loserFlor = secondBeatFirst ? firstScore : secondScore;

      const winningTeamFlorSeats = (winnerTeam === 0 ? team0FlorSeats : team1FlorSeats)
        .slice()
        .sort((a, b) => b.florPoints - a.florPoints);
      const extraTeammateFlores = Math.max(0, winningTeamFlorSeats.length - 1);

      const revealedEnvites: RevealedEnviteEntry[] = secondBeatFirst
        ? [
            buildFlorEntry(firstSeat, firstScore, false),
            ...winningTeamFlorSeats.map((ws) => buildFlorEntry(ws, ws.florPoints, true)),
          ]
        : winningTeamFlorSeats.map((ws) => buildFlorEntry(ws, ws.florPoints, true));

      const faltaPts = calculateFaltaPoints(state.scores);
      const isFalta = Boolean(state.acceptedFlor?.isFalta || state.acceptedEnvido?.isFalta);
      const baseFlorStake = state.acceptedFlor ? state.acceptedFlor.stake : 3;
      const envidoExtra = state.acceptedEnvido ? state.acceptedEnvido.stake : 0;
      const totalPts = isFalta
        ? faltaPts
        : baseFlorStake + envidoExtra + extraTeammateFlores * 3;
      const extraNote = extraTeammateFlores > 0 ? ` + ${extraTeammateFlores} Flor de compañero` : '';
      const label =
        envidoExtra > 0
          ? `Flor con Envido (${bestFlor} vs ${loserFlor} pts${extraNote})`
          : `Flor (${bestFlor} vs ${loserFlor} pts${extraNote})`;

      state.florResolved = true;
      state.envidoResolved = true;
      state.acceptedFlor = null;
      state.acceptedEnvido = null;
      const matchEnded = awardPoints(room, winnerTeam, totalPts, label);
      return {
        matchEnded,
        revealedEnvites,
      };
    } else {
      // Only one team has Flor -> Flor wins and normally cancels ordinary Envido;
      // Exception: Flor Reservada (Perico + Perica) wins Flor (even if unsung/A Ley) AND wins any accepted Envido!
      const winnerTeam: TeamId = team0HasFlor ? 0 : 1;
      const winningSeats = (team0HasFlor ? team0FlorSeats : team1FlorSeats)
        .slice()
        .sort((a, b) => b.florPoints - a.florPoints);
      const bestFlor = winningSeats[0].florPoints;
      const extraTeammateFlores = Math.max(0, winningSeats.length - 1);
      const hasReservada = winningSeats.some((s) => Boolean(s.hasFlorReservada));
      const hadAcceptedEnvido = Boolean(state.acceptedEnvido);
      const envidoPts =
        hasReservada && state.acceptedEnvido
          ? state.acceptedEnvido.isFalta
            ? calculateFaltaPoints(state.scores)
            : state.acceptedEnvido.stake
          : 0;
      const isFalta = Boolean(
        state.acceptedFlor?.isFalta || (hasReservada && state.acceptedEnvido?.isFalta)
      );
      const baseStake = state.acceptedFlor ? state.acceptedFlor.stake : 3;
      const pts = isFalta
        ? calculateFaltaPoints(state.scores)
        : baseStake + extraTeammateFlores * 3 + envidoPts;

      if (hasReservada && hadAcceptedEnvido) {
        addLog(
          room,
          `¡Flor Reservada (Perico y Perica)! Se gana la Flor (${bestFlor} pts) y el envite (+${envidoPts} pts) aunque el rival no tuviera Flor.`,
          winnerTeam
        );
      } else if (hadAcceptedEnvido) {
        addLog(room, `La Flor (${bestFlor} pts) supera y anula el Envido ordinario.`);
      }

      const label = hasReservada
        ? hadAcceptedEnvido
          ? `Flor Reservada con Envite (${bestFlor} pts)`
          : `Flor Reservada (${bestFlor} pts)`
        : winningSeats.length > 1
          ? `${winningSeats.length} Flores de Equipo (${winningSeats.map((s) => `${s.florPoints} pts`).join(' y ')})`
          : `Flor (${bestFlor} pts)`;

      state.florResolved = true;
      state.envidoResolved = true;
      state.acceptedFlor = null;
      state.acceptedEnvido = null;
      const matchEnded = awardPoints(room, winnerTeam, pts, label);
      return {
        matchEnded,
        revealedEnvites: winningSeats.map((ws) => buildFlorEntry(ws, ws.florPoints, true)),
      };
    }
  }

  // Neither team has active Flor -> resolve accepted Envido ("Quiero" al envite).
  // Mano presents first; the rival ONLY shows their Envido (and any passed card needed for it)
  // if their score is STRICTLY GREATER than the presented score (otherwise "Son buenas").
  if (state.acceptedEnvido) {
    let best0 = -1;
    let bestSeatIdx0: number | null = null;
    let best1 = -1;
    let bestSeatIdx1: number | null = null;

    for (const seatIdx of order) {
      const seat = state.seats[seatIdx];
      if (seat.florState === 'hidden_for_ley') continue;
      if (seat.team === 0 && seat.envidoPoints > best0) {
        best0 = seat.envidoPoints;
        bestSeatIdx0 = seatIdx;
      }
      if (seat.team === 1 && seat.envidoPoints > best1) {
        best1 = seat.envidoPoints;
        bestSeatIdx1 = seatIdx;
      }
    }

    const buildEnvidoEntry = (seatIdx: number, isWinner: boolean): RevealedEnviteEntry => {
      const s = state.seats[seatIdx];
      const fullCards = [...s.playedCards.map((p) => p.card), ...s.hand];
      const hiddenCardIds = new Set<string>([
        ...s.playedCards.filter((p) => p.faceDown).map((p) => p.card.id),
        ...s.hand.map((c) => c.id),
      ]);
      return {
        kind: 'envido',
        seat: s.seat,
        name: s.name,
        team: s.team,
        points: s.envidoPoints,
        cards: getBestEnvidoCards(fullCards, state.vira, hiddenCardIds),
        isWinner,
      };
    };

    const firstTeam = getTeamForSeat(state.manoSeat);
    const secondTeam = (firstTeam === 0 ? 1 : 0) as TeamId;
    const firstIdx = firstTeam === 0 ? bestSeatIdx0 : bestSeatIdx1;
    const secondIdx = secondTeam === 0 ? bestSeatIdx0 : bestSeatIdx1;
    const firstScore = firstTeam === 0 ? best0 : best1;
    const secondScore = secondTeam === 0 ? best0 : best1;

    const revealedEnvites: RevealedEnviteEntry[] = [];
    let winnerTeam: TeamId = state.acceptedEnvido.calledByTeam;
    let bestScore = 0;

    if (firstIdx !== null && secondIdx !== null) {
      if (secondScore > firstScore) {
        winnerTeam = secondTeam;
        bestScore = secondScore;
        revealedEnvites.push(buildEnvidoEntry(firstIdx, false));
        revealedEnvites.push(buildEnvidoEntry(secondIdx, true));
      } else {
        winnerTeam = firstTeam;
        bestScore = firstScore;
        revealedEnvites.push(buildEnvidoEntry(firstIdx, true));
      }
    } else if (firstIdx !== null) {
      winnerTeam = firstTeam;
      bestScore = firstScore;
      revealedEnvites.push(buildEnvidoEntry(firstIdx, true));
    } else if (secondIdx !== null) {
      winnerTeam = secondTeam;
      bestScore = secondScore;
      revealedEnvites.push(buildEnvidoEntry(secondIdx, true));
    }

    const pts = state.acceptedEnvido.isFalta
      ? calculateFaltaPoints(state.scores)
      : state.acceptedEnvido.stake;
    state.envidoResolved = true;
    state.acceptedEnvido = null;
    const matchEnded = awardPoints(room, winnerTeam, pts, `Envido (${bestScore} pts)`);
    return {
      matchEnded,
      revealedEnvites,
    };
  }

  return { matchEnded: false, revealedEnvites: [] };
}

const HAND_REVIEW_DELAY_MS = 5000;

function revealTapadaCardsIfTrucoAccepted(room: InternalRoom) {
  const { state } = room;
  if (state.trucoLevel <= 0) return;

  const baza2Cards = state.allBazasCards[1] ?? [];
  const markRevealed = (list: PlayedCard[]) => {
    for (const p of list) {
      if (p.tapada && !p.tapadaRevealed) {
        p.tapadaRevealed = true;
      }
    }
  };

  const unrevealed = baza2Cards.filter((p) => p.tapada && !p.tapadaRevealed);
  if (unrevealed.length === 0) return;

  for (const p of unrevealed) {
    p.tapadaRevealed = true;
    const rivalMaxBaza2 = Math.max(
      ...baza2Cards
        .filter((c) => c.team !== p.team)
        .map((c) => getPlayedCardPower(c, state.vira)),
      0
    );
    const tapadaPwr = getCardPower(p.card, state.vira);
    const outcome =
      rivalMaxBaza2 <= 0 || tapadaPwr > rivalMaxBaza2
        ? '¡Mató la 2.ª baza!'
        : tapadaPwr === rivalMaxBaza2
          ? '¡Empató la 2.ª baza!'
          : 'No mataba (jugada de presión)';
    addLog(
      room,
      `Se destapa la carta tapada de ${state.seats[p.seat]?.name}: ${formatCardName(p.card, state.vira)} (${outcome}).`,
      p.team
    );
  }

  for (const seat of state.seats) {
    markRevealed(seat.playedCards);
  }
  markRevealed(state.currentBazaCards);
}

function scheduleHandResolution(
  room: InternalRoom,
  winnerTeam: TeamId,
  reason: string,
  trucoPoints: number
) {
  clearRoomTimers(room);
  const { state } = room;
  revealTapadaCardsIfTrucoAccepted(room);
  state.phase = 'HAND_REVIEW';
  state.handReviewUntil = Date.now() + HAND_REVIEW_DELAY_MS;
  state.activeQuery = null;

  room.handFinishTimer = setTimeout(() => {
    room.handFinishTimer = null;
    if (!rooms.has(state.roomId) || state.phase !== 'HAND_REVIEW') return;
    finishHand(room, winnerTeam, reason, trucoPoints);
  }, HAND_REVIEW_DELAY_MS);
}

function finishHand(
  room: InternalRoom,
  winnerTeam: TeamId,
  reason: string,
  trucoPoints: number,
  allowTapadaReveal = true
) {
  clearRoomTimers(room);
  const { state } = room;
  state.handReviewUntil = null;
  if (allowTapadaReveal) {
    revealTapadaCardsIfTrucoAccepted(room);
  }

  // 1. Settle deferred Flor & Envido first (official Venezuelan Truco scoring order)
  const { matchEnded: matchEndedByEnvite, revealedEnvites } =
    resolveDeferredEnvitesAtHandEnd(room);

  // 2. Award Truco points if game hasn't already hit 24 from Flor/Envido
  const matchEnded = matchEndedByEnvite
    ? true
    : awardPoints(room, winnerTeam, trucoPoints, reason);

  state.handSummary = {
    winnerTeam,
    reason,
    pointsAwarded: [...room.handPointsAwarded],
    revealedEnvites,
  };

  // Update adaptive PartnerProfile for human players who had a bot partner (or in 1v1 human tracking)
  for (const seat of state.seats) {
    if (!seat.isBot && seat.id) {
      const partnerIdx = getPartnerSeat(seat.seat, state.seats.length);
      const hasBotPartner = partnerIdx !== null && state.seats[partnerIdx]?.isBot;
      if (hasBotPartner || state.mode === '1v1') {
        const current = getPartnerProfile(seat.id, `${seat.id}@kings.hub`);
        const allCards = [...seat.playedCards.map((p) => p.card), ...seat.hand];
        const updated = updateProfileFromHand(current, allCards, state.vira, room.telemetry);
        savePartnerProfile(updated);
      }
    }
  }

  if (!matchEnded) {
    state.phase = 'HAND_END';
  }
  broadcastRoom(room);
}

function acceptEnvidoWithoutRevealing(room: InternalRoom, acceptingSeatIdx: number) {
  const { state } = room;
  const pending = state.pendingEnvido;
  if (!pending) return;

  const acceptingTeam = state.seats[acceptingSeatIdx].team;
  state.acceptedEnvido = {
    stake: pending.currentStake,
    isFalta: pending.isFalta,
    calledByTeam: pending.calledByTeam,
    acceptedByTeam: acceptingTeam,
  };
  state.envidoResolved = true;
  state.pendingEnvido = null;
  state.activeQuery = null;

  addLog(
    room,
    `${state.seats[acceptingSeatIdx].name} dice ¡Quiero! (El envite se define al finalizar la mano).`,
    acceptingTeam
  );

  // Restore Truco if Envido interrupted a Truco call ("El Envido está primero")
  if (room.savedPendingTruco) {
    state.pendingTruco = room.savedPendingTruco;
    room.savedPendingTruco = null;
  }
}

function acceptFlorWithoutRevealing(room: InternalRoom, acceptingSeatIdx: number) {
  const { state } = room;
  const pending = state.pendingFlor;
  if (!pending) return;

  const acceptingSeat = state.seats[acceptingSeatIdx];
  const acceptingTeam = acceptingSeat.team;
  const teamHasFlor = state.seats.some(
    (s) => s.team === acceptingTeam && !s.folded && s.hasFlor
  );

  if (
    acceptingSeat.hasFlor &&
    (acceptingSeat.florState === 'available' || acceptingSeat.florState === 'hidden_for_ley')
  ) {
    acceptingSeat.florState = state.bazaIndex === 1 ? 'sung_ley' : 'sung_entrada';
  }

  state.acceptedFlor = {
    stake: pending.currentStake,
    isFalta: Boolean(pending.isFalta || pending.level === 3),
    calledByTeam: pending.calledByTeam,
    acceptedByTeam: acceptingTeam,
    bothHaveFlor: teamHasFlor,
  };
  state.florResolved = true;
  state.pendingFlor = null;

  addLog(
    room,
    teamHasFlor
      ? `${acceptingSeat.name} dice ¡Con Flor Quiero! (Se compara al finalizar la mano).`
      : `${acceptingSeat.name} acepta la Flor (Se suma al finalizar la mano).`,
    acceptingTeam
  );

  if (room.savedPendingTruco) {
    state.pendingTruco = room.savedPendingTruco;
    room.savedPendingTruco = null;
  }
}

function advanceTurnAfterCardPlay(room: InternalRoom) {
  const { state } = room;
  const unfoldedSeats = state.seats.filter((s) => !s.folded);
  const allUnfoldedPlayed =
    unfoldedSeats.length > 0 &&
    unfoldedSeats.every((s) => state.currentBazaCards.some((c) => c.seat === s.seat));

  if (allUnfoldedPlayed) {
    // Baza completed!
    const manoTeam = getTeamForSeat(state.manoSeat);
    const hasUnrevealedBaza2Tapada =
      state.bazaIndex === 1 &&
      state.currentBazaCards.some((c) => Boolean(c.tapada && !c.tapadaRevealed));

    if (hasUnrevealedBaza2Tapada) {
      // Keep Baza 2 hidden ("oculta") until Truco completes in Baza 3 (and ONLY reveal if Truco was accepted)
      state.bazaWinners.push('oculta');
      addLog(room, `Baza 2 completada con carta tapada (se define al terminar el Truco).`);

      state.bazaIndex = 2;
      state.teamDirectives = [null, null];
      state.partnerHoldTeams = [false, false];
      room.partnerHoldUntil = [0, 0];
      state.vengoResolvedBaza = -1;

      const visibleCards = state.currentBazaCards.filter((c) => !(c.tapada && !c.tapadaRevealed));
      let nextLeader = state.manoSeat;
      if (visibleCards.length > 0) {
        let bestPwr = -1;
        for (const vc of visibleCards) {
          const pwr = getPlayedCardPower(vc, state.vira);
          if (pwr > bestPwr) {
            bestPwr = pwr;
            nextLeader = vc.seat;
          }
        }
      }
      state.currentBazaCards = [];
      state.turnSeat = nextLeader;
      return;
    }

    const bazaWinner = resolveBazaWinner(state.currentBazaCards, state.vira);
    state.bazaWinners.push(bazaWinner);

    if (bazaWinner === 'parda') {
      addLog(room, `Baza ${state.bazaIndex + 1}: ¡Parda (Empate)!`);
    } else {
      addLog(
        room,
        `Baza ${state.bazaIndex + 1} para ${bazaWinner === 0 ? 'Nosotros' : 'Ellos'}.`,
        bazaWinner
      );
    }

    let handWinner: TeamId | null = null;
    if (state.bazaIndex === 2 && state.bazaWinners[1] === 'oculta') {
      const actualBaza2Winner = resolveBazaWinner(state.allBazasCards[1] ?? [], state.vira);
      if (state.trucoLevel > 0) {
        // Rival accepted Truco -> reveal 2nd tapada card now so 1st, 2nd & 3rd bazas are all visible!
        revealTapadaCardsIfTrucoAccepted(room);
        state.bazaWinners[1] = actualBaza2Winner;
        addLog(
          room,
          actualBaza2Winner === 'parda'
            ? 'Al destapar la 2.ª carta: ¡Baza 2 fue Parda!'
            : `Al destapar la 2.ª carta: Baza 2 fue para ${actualBaza2Winner === 0 ? 'Nosotros' : 'Ellos'}.`,
          actualBaza2Winner === 'parda' ? undefined : actualBaza2Winner
        );
        handWinner = resolveTrucoHandWinner(state.bazaWinners, manoTeam);
      } else {
        // Truco was NEVER accepted -> keep tapada hidden white card, resolve winner internally
        handWinner = resolveTrucoHandWinner(
          [state.bazaWinners[0], actualBaza2Winner, state.bazaWinners[2]],
          manoTeam
        );
      }
    } else {
      handWinner = resolveTrucoHandWinner(state.bazaWinners, manoTeam);
    }

    if (handWinner !== null) {
      const pts = getTrucoAcceptPoints(state.trucoLevel, state.scores);
      const label =
        state.trucoLevel === 0 ? 'Mano ganada' : getTrucoLabel(state.trucoLevel);
      scheduleHandResolution(room, handWinner, label, pts);
      return;
    }

    // Start next baza and clear round-specific directives
    state.bazaIndex = (state.bazaIndex + 1) as 0 | 1 | 2;
    state.teamDirectives = [null, null];
    state.partnerHoldTeams = [false, false];
    room.partnerHoldUntil = [0, 0];
    state.vengoResolvedBaza = -1;

    // Next leader is the player who played the winning card of this baza (or Mano if parda)
    let nextLeader = state.manoSeat;
    if (bazaWinner !== 'parda') {
      const winnerCards = state.currentBazaCards.filter((c) => c.team === bazaWinner);
      if (winnerCards.length > 0) {
        nextLeader = winnerCards[0].seat;
        let bestPwr = getPlayedCardPower(winnerCards[0], state.vira);
        for (const wc of winnerCards) {
          const pwr = getPlayedCardPower(wc, state.vira);
          if (pwr > bestPwr) {
            bestPwr = pwr;
            nextLeader = wc.seat;
          }
        }
      }
    }

    state.currentBazaCards = [];
    state.turnSeat = nextLeader;
  } else {
    // Move to next unfolded seat
    let next = getNextSeat(state.turnSeat, state.seats.length);
    while (state.seats[next].folded) {
      next = getNextSeat(next, state.seats.length);
    }
    state.turnSeat = next;
  }
}

function getRoomPartnerProfile(room: InternalRoom): ReturnType<typeof getPartnerProfile> {
  // Find primary human user in room for AI adaptation
  const human = room.state.seats.find((s) => !s.isBot && s.id);
  if (!human) {
    return getPartnerProfile('default_local', 'player@kings.hub');
  }
  return getPartnerProfile(human.id, `${human.id}@kings.hub`);
}

function scheduleBotIfNeeded(room: InternalRoom) {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }

  const { state } = room;
  if (state.phase !== 'PLAYING') return;

  // Wait if a bot asked a query to a human ('vengo' / 'vengo_fallback' wait until answered; others wait up to 20s)
  if (
    state.activeQuery &&
    !state.activeQuery.answerText &&
    !state.seats[state.activeQuery.toSeat]?.isBot &&
    (state.activeQuery.type === 'vengo' ||
      state.activeQuery.type === 'vengo_fallback' ||
      Date.now() < room.queryWaitUntil)
  ) {
    room.botTimer = setTimeout(() => scheduleBotIfNeeded(room), 600);
    return;
  }

  // Determine which bot needs to act
  let actingBotSeat: number | null = null;

  // 1. Pending query targeting a bot
  if (
    state.activeQuery &&
    !state.activeQuery.answerText &&
    state.seats[state.activeQuery.toSeat]?.isBot
  ) {
    actingBotSeat = state.activeQuery.toSeat;
  }
  // 1.5. Pending Privo awaiting a team
  else if (state.pendingPrivo) {
    const teamSeats = state.seats.filter(
      (s) => s.team === state.pendingPrivo!.awaitingTeam && !s.folded
    );
    const hasHuman = teamSeats.some((s) => !s.isBot);
    if (!hasHuman) {
      const bot = teamSeats.find((s) => s.isBot);
      if (bot) actingBotSeat = bot.seat;
    } else {
      if (state.pendingPrivo.kind === 'flor') {
        const botWithFlor = teamSeats.find((s) => s.isBot && s.hasFlor);
        const humanHasFlor = teamSeats.some((s) => !s.isBot && s.hasFlor);
        if (botWithFlor && !humanHasFlor) actingBotSeat = botWithFlor.seat;
      }
    }
  }
  // 2. Pending Flor awaiting a team with a bot who actually has Flor
  else if (state.pendingFlor) {
    const teamSeats = state.seats.filter(
      (s) => s.team === state.pendingFlor!.awaitingTeam && !s.folded
    );
    const bot = teamSeats.find((s) => s.isBot && s.hasFlor);
    const humanHasFlor = teamSeats.some((s) => !s.isBot && s.hasFlor);
    if (bot && !humanHasFlor) actingBotSeat = bot.seat;
  }
  // 3. Pending Envido awaiting a team -> counter-clockwise right responderSeat acts (even if partner is human!)
  else if (state.pendingEnvido) {
    const pending = state.pendingEnvido;
    const teamSeats = state.seats.filter(
      (s) => s.team === pending.awaitingTeam && !s.folded
    );
    const respSeat = pending.responderSeat;
    if (
      pending.deferredToPartnerBySeat !== null &&
      pending.deferredToPartnerBySeat !== undefined
    ) {
      const partnerIdx = getPartnerSeat(pending.deferredToPartnerBySeat, state.seats.length);
      if (partnerIdx !== null && state.seats[partnerIdx]?.isBot && !state.seats[partnerIdx].folded) {
        actingBotSeat = partnerIdx;
      }
    } else if (
      respSeat !== undefined &&
      state.seats[respSeat] &&
      !state.seats[respSeat].folded
    ) {
      if (state.seats[respSeat].isBot) {
        actingBotSeat = respSeat;
      }
    } else {
      const hasHuman = teamSeats.some((s) => !s.isBot);
      if (!hasHuman) {
        const bot = teamSeats.find((s) => s.isBot);
        if (bot) actingBotSeat = bot.seat;
      }
    }
  }
  // 4. Pending Truco awaiting a team -> counter-clockwise right responderSeat acts (consulting partner if 2v2)
  else if (state.pendingTruco) {
    const pending = state.pendingTruco;
    const teamSeats = state.seats.filter(
      (s) => s.team === pending.awaitingTeam && !s.folded
    );
    const respSeat = pending.responderSeat;
    if (
      respSeat !== undefined &&
      state.seats[respSeat] &&
      !state.seats[respSeat].folded
    ) {
      if (state.seats[respSeat].isBot) {
        actingBotSeat = respSeat;
      }
    } else {
      const hasHuman = teamSeats.some((s) => !s.isBot);
      if (!hasHuman) {
        const bot = teamSeats.find((s) => s.isBot);
        if (bot) actingBotSeat = bot.seat;
      }
    }
  }
  // 5. Normal turn
  else if (state.seats[state.turnSeat]?.isBot) {
    actingBotSeat = state.turnSeat;
  }

  if (actingBotSeat === null) return;

  const actingBotTeam = state.seats[actingBotSeat].team;
  if (room.partnerHoldUntil[actingBotTeam] > Date.now()) {
    room.botTimer = setTimeout(() => scheduleBotIfNeeded(room), 500);
    return;
  }
  if (state.partnerHoldTeams?.[actingBotTeam]) {
    state.partnerHoldTeams[actingBotTeam] = false;
    room.partnerHoldUntil[actingBotTeam] = 0;
  }

  const targetSeat = actingBotSeat;
  const elapsedSinceCanto = room.lastCantoAt > 0 ? Date.now() - room.lastCantoAt : 99999;
  const remainingCantoWait = Math.max(0, 2000 - elapsedSinceCanto);
  const isCantoOrQuery = Boolean(
    state.pendingEnvido ||
      state.pendingFlor ||
      state.pendingTruco ||
      (state.activeQuery && !state.activeQuery.answerText)
  );
  const baseDelay = isCantoOrQuery ? 2000 : 1050;
  const delay = Math.max(remainingCantoWait, baseDelay) + Math.floor(Math.random() * 350);

  room.botTimer = setTimeout(() => {
    const profile = getRoomPartnerProfile(room);
    const decision = decideBotAction(room.state, targetSeat, profile, room.telemetry);
    if (!decision) return;

    const botId = room.state.seats[targetSeat].id;
    const botSayText = decision.type === 'play_card' ? decision.sayText : undefined;
    applyActionInternal(room, targetSeat, botId, decision, botSayText);
  }, delay);
}

export function handleUserAction(
  roomId: string,
  user: KingsUser,
  action: PlayerAction
): { ok: boolean; error?: string } {
  const room = findRoomByCodeOrId(roomId);
  if (!room) return { ok: false, error: 'Sala no encontrada' };

  if (action.type === 'leave_room') {
    leaveRoom(room.state.roomId, user);
    return { ok: true };
  }

  if (action.type === 'start_match') {
    const isSeatedUser = room.state.seats.some((s) => s.id === user.id);
    if (room.state.phase !== 'LOBBY' || (!isSeatedUser && room.state.hostUserId !== user.id)) {
      return { ok: false, error: 'No permitido' };
    }
    if (room.state.seats.some((s) => s.id === '')) {
      return { ok: false, error: 'Completa todos los asientos con jugadores o bots' };
    }
    room.state.scores = [0, 0];
    room.state.handNumber = 0;
    room.state.matchWinnerTeam = null;
    startNewHand(room);
    return { ok: true };
  }

  if (action.type === 'switch_mode') {
    const isSeatedUser = room.state.seats.some((s) => s.id === user.id);
    if (room.state.phase !== 'LOBBY' || (!isSeatedUser && room.state.hostUserId !== user.id)) {
      return { ok: false, error: 'No permitido' };
    }
    room.state.mode = action.mode;
    room.state.seats = createInitialSeats(action.mode, user, true);
    broadcastRoom(room);
    return { ok: true };
  }

  if (action.type === 'configure_seat') {
    if (room.state.phase !== 'LOBBY') {
      return { ok: false, error: 'No permitido' };
    }
    const target = room.state.seats[action.seat];
    if (!target) return { ok: false, error: 'Asiento inválido' };

    if (action.action === 'add_bot') {
      if (target.id !== '' && !target.isBot) {
        return { ok: false, error: 'Hay un jugador humano en este asiento' };
      }
      const usedIds = room.state.seats
        .filter((s) => s.seat !== action.seat)
        .map((s) => s.botPersonalityId)
        .filter((v): v is string => Boolean(v));
      const requested = action.personalityId
        ? pickUniqueBotPersonalities(20).find((p) => p.id === action.personalityId)
        : undefined;
      if (requested && usedIds.includes(requested.id)) {
        return { ok: false, error: `${requested.name} ya está en otro asiento de la mesa` };
      }
      const persona = requested ?? pickUniqueBotPersonalities(1, usedIds)[0];
      target.id = `bot_${action.seat}_${makeId('b')}`;
      target.name = persona.name;
      target.isBot = true;
      target.botPersonalityId = persona.id;
      target.botArchetype = persona.archetype;
      target.connected = true;
    } else {
      if (target.id !== '' && !target.isBot) {
        return { ok: false, error: 'No puedes expulsar a otro jugador sentado' };
      }
      target.id = '';
      target.name = `Asiento ${action.seat + 1} (Libre)`;
      target.isBot = false;
      target.botPersonalityId = undefined;
      target.botArchetype = undefined;
      target.connected = false;
    }
    broadcastRoom(room);
    broadcastLobbyRooms();
    return { ok: true };
  }

  if (action.type === 'kick_player') {
    if (room.state.hostUserId !== user.id) {
      return { ok: false, error: 'Solo el creador de la mesa puede sacar a un jugador' };
    }
    const target = room.state.seats[action.seat];
    if (!target || target.id === '' || target.isBot) {
      return { ok: false, error: 'No hay un jugador humano en ese asiento' };
    }
    if (target.id === user.id) {
      return { ok: false, error: 'Usa Abandonar / Salir para retirarte de la mesa' };
    }

    const kickedUserId = target.id;
    const kickedName = target.name;
    const sockets = room.clients.get(kickedUserId);
    if (sockets) {
      const payload = JSON.stringify({
        type: 'room_expired',
        reason: 'El creador de la mesa cedió tu puesto para que ingrese otro jugador.',
      });
      for (const ws of sockets) {
        try {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(payload);
          }
          ws.close();
        } catch {
          // Ignore
        }
      }
      room.clients.delete(kickedUserId);
    }

    if (room.state.phase === 'LOBBY') {
      target.id = '';
      target.name = `Asiento ${target.seat + 1} (Libre)`;
      target.isBot = false;
      target.botPersonalityId = undefined;
      target.botArchetype = undefined;
      target.connected = false;
      addLog(room, `${kickedName} fue retirado de la sala por el creador (asiento libre).`);
    } else {
      const usedIds = room.state.seats
        .filter((s) => s.seat !== target.seat)
        .map((s) => s.botPersonalityId)
        .filter((v): v is string => Boolean(v));
      const persona = pickUniqueBotPersonalities(1, usedIds)[0];
      target.id = `bot_${target.seat}_${makeId('b')}`;
      target.name = persona.name;
      target.isBot = true;
      target.botPersonalityId = persona.id;
      target.botArchetype = persona.archetype;
      target.connected = true;

      if (
        room.state.activeQuery &&
        (room.state.activeQuery.fromSeat === target.seat ||
          room.state.activeQuery.toSeat === target.seat)
      ) {
        room.state.activeQuery = null;
      }
      addLog(
        room,
        `${kickedName} fue retirado por el creador; entra ${persona.name} (puesto disponible para otro jugador).`,
        target.team
      );
    }

    broadcastRoom(room);
    broadcastLobbyRooms();
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'join_team') {
    const seats = room.state.seats;
    const existingSeat = seats.find((s) => s.id === user.id);

    if (room.state.phase === 'LOBBY') {
      const target =
        action.seat !== undefined
          ? seats[action.seat]
          : seats.find((s) => s.team === action.team && s.id === '') ||
            seats.find((s) => s.team === action.team && s.isBot);

      if (!target) {
        return { ok: false, error: 'No hay puestos disponibles en ese equipo' };
      }
      if (target.id !== '' && !target.isBot && target.id !== user.id) {
        return { ok: false, error: 'Ese asiento ya está ocupado por otro jugador' };
      }
      if (existingSeat && existingSeat.seat === target.seat) {
        existingSeat.connected = true;
        broadcastRoom(room);
        return { ok: true };
      }

      if (existingSeat) {
        existingSeat.id = '';
        existingSeat.name = `Asiento ${existingSeat.seat + 1} (Libre)`;
        existingSeat.isBot = false;
        existingSeat.botPersonalityId = undefined;
        existingSeat.botArchetype = undefined;
        existingSeat.connected = false;
      }

      target.id = user.id;
      target.name = user.name;
      target.isBot = false;
      target.botPersonalityId = undefined;
      target.botArchetype = undefined;
      target.connected = true;

      broadcastRoom(room);
      broadcastLobbyRooms();
      return { ok: true };
    }

    // Active match: unseated invited player picks Equipo A or Equipo B (free seat or replaces a bot on that team)
    if (existingSeat) {
      return { ok: false, error: 'Ya tienes un puesto asignado en esta mesa' };
    }
    const target =
      (action.seat !== undefined ? seats[action.seat] : undefined) ||
      seats.find((s) => s.team === action.team && s.id === '') ||
      seats.find((s) => s.team === action.team && s.isBot);

    if (!target || (target.id !== '' && !target.isBot)) {
      return { ok: false, error: 'Ese equipo ya está completo con jugadores humanos' };
    }

    const replacedName = target.isBot ? target.name : null;
    target.id = user.id;
    target.name = user.name;
    target.isBot = false;
    target.botPersonalityId = undefined;
    target.botArchetype = undefined;
    target.connected = true;

    addLog(
      room,
      replacedName
        ? `${user.name} ingresa al Equipo ${target.team === 0 ? 'A' : 'B'} (reemplaza a ${replacedName}).`
        : `${user.name} se une al Equipo ${target.team === 0 ? 'A' : 'B'}.`,
      target.team
    );
    broadcastRoom(room);
    broadcastLobbyRooms();
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'rematch') {
    room.state.scores = [0, 0];
    room.state.handNumber = 0;
    room.state.matchWinnerTeam = null;
    startNewHand(room);
    return { ok: true };
  }

  if (action.type === 'next_hand') {
    if (room.state.phase === 'HAND_END') {
      startNewHand(room);
    }
    return { ok: true };
  }

  const seatObj = room.state.seats.find((s) => s.id === user.id);
  if (!seatObj) return { ok: false, error: 'Elige tu equipo para jugar en esta mesa' };

  return applyActionInternal(room, seatObj.seat, user.id, action);
}

function applyActionInternal(
  room: InternalRoom,
  seatIdx: number,
  actorId: string,
  action: PlayerAction,
  botSayText?: string
): { ok: boolean; error?: string } {
  const { state } = room;
  const seat = state.seats[seatIdx];
  if (!seat || seat.id !== actorId) return { ok: false, error: 'Actor inválido' };

  if (action.type === 'chat_message') {
    const clean =
      typeof action.text === 'string' ? action.text.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
    if (!clean) {
      return { ok: false, error: 'Escribe un mensaje antes de enviar' };
    }
    addBubble(room, seatIdx, clean, 'canto');
    addLog(room, `${seat.name} dice: "${clean}"`, seat.team);
    broadcastRoom(room);
    return { ok: true };
  }

  if (action.type === 'finish_peek') {
    if (state.phase === 'DEALING_PEEK') {
      if (!state.peekReadySeats.includes(seatIdx)) {
        state.peekReadySeats.push(seatIdx);
      }
      const humanSeats = state.seats.filter((s) => !s.isBot);
      if (humanSeats.every((h) => state.peekReadySeats.includes(h.seat))) {
        clearRoomTimers(room);
        state.phase = 'PLAYING';
      }
      broadcastRoom(room);
      scheduleBotIfNeeded(room);
    }
    return { ok: true };
  }

  if (state.phase !== 'PLAYING') {
    return { ok: false, error: 'La mano no está activa' };
  }

  // Pause/unpause partner bot while human partner has the Signal menu open
  if (action.type === 'hold_partner') {
    if (state.mode !== '2v2') return { ok: true };
    if (!state.partnerHoldTeams) state.partnerHoldTeams = [false, false];
    if (action.hold && !seat.folded) {
      room.partnerHoldUntil[seat.team] = Date.now() + 60_000;
      state.partnerHoldTeams[seat.team] = true;
    } else {
      room.partnerHoldUntil[seat.team] = 0;
      state.partnerHoldTeams[seat.team] = false;
    }
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  // Consultas en mesa (2v2)
  if (action.type === 'ask_query') {
    if (state.mode !== '2v2') return { ok: false, error: 'Solo disponible en 2v2' };
    const partnerIdx = getPartnerSeat(seatIdx, 4);
    if (partnerIdx === null) return { ok: false, error: 'Sin compañero' };

    room.partnerHoldUntil[seat.team] = 0;
    if (state.partnerHoldTeams) state.partnerHoldTeams[seat.team] = false;

    let oppMax = -1;
    let teamMax = -1;
    for (const p of state.currentBazaCards) {
      const pwr = getPlayedCardPower(p, state.vira);
      if (p.team === seat.team) {
        if (pwr > teamMax) teamMax = pwr;
      } else {
        if (pwr > oppMax) oppMax = pwr;
      }
    }

    const questionText =
      action.queryType === 'vengo'
        ? '¿Voy?'
        : action.queryType === 'vengo_fallback'
          ? 'No puedo con algo mayor, ¿juego la mayor o paso?'
          : action.queryType === 'juego'
            ? seat.isBot && state.turnSeat === seatIdx && !state.pendingTruco
              ? '¿Qué tienes? ¿Pego Truco?'
              : '¿Qué tienes?'
            : '¿Cómo estás de Envite?';

    state.activeQuery = {
      id: makeId('q'),
      fromSeat: seatIdx,
      toSeat: partnerIdx,
      type: action.queryType,
      questionText,
      timestamp: Date.now(),
    };

    if (state.pendingEnvido && state.pendingEnvido.awaitingTeam === seat.team) {
      state.pendingEnvido.consultedByBot = true;
    }
    if (state.pendingTruco && state.pendingTruco.awaitingTeam === seat.team) {
      state.pendingTruco.consultedByBot = true;
    }

    if (seat.isBot) {
      room.telemetry.botQueriedThisHand = true;
      if (action.queryType === 'envido') {
        room.telemetry.botQueriedEnvidoThisHand = true;
      } else if (
        action.queryType === 'juego' &&
        !room.telemetry.botQueriedJuegoBazas.includes(state.bazaIndex)
      ) {
        room.telemetry.botQueriedJuegoBazas.push(state.bazaIndex);
      }
      room.queryWaitUntil = !state.seats[partnerIdx].isBot
        ? action.queryType === 'vengo' || action.queryType === 'vengo_fallback'
          ? Number.MAX_SAFE_INTEGER
          : Date.now() + 20000
        : 0;
    } else {
      room.telemetry.humanQueryType = action.queryType;
    }

    addBubble(room, seatIdx, questionText, 'query', seat.team, 'Seña al compañero');
    addLog(
      room,
      `${seat.name} (seña): "${questionText}"`,
      seat.team,
      seat.team,
      `${seat.name} hizo seña a su compañero.`
    );
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'answer_query') {
    if (!state.activeQuery || state.activeQuery.toSeat !== seatIdx) {
      return { ok: false, error: 'No hay consulta pendiente para ti' };
    }
    state.activeQuery.answerText = action.answer;
    if (state.activeQuery.type === 'vengo' || state.activeQuery.type === 'vengo_fallback') {
      state.vengoResolvedBaza = state.bazaIndex;
    }
    room.queryWaitUntil = 0;
    if (!seat.isBot) {
      room.telemetry.humanQueryAnswer = action.answer;
    }
    addBubble(room, seatIdx, action.answer, 'reply', seat.team, 'Respondió al compañero');
    addLog(
      room,
      `${seat.name} responde (privado): "${action.answer}"`,
      seat.team,
      seat.team,
      `${seat.name} respondió a su compañero.`
    );
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  // Tactical directive to partner in 2v2 (clears partner hold and overrides any pending team query immediately)
  if (action.type === 'send_directive') {
    if (state.mode !== '2v2') return { ok: false, error: 'Solo disponible en 2v2' };
    if (seat.folded) return { ok: false, error: 'Te fuiste al mazo' };
    room.partnerHoldUntil[seat.team] = 0;
    if (state.partnerHoldTeams) state.partnerHoldTeams[seat.team] = false;
    state.teamDirectives[seat.team] = action.directive;

    if (
      state.activeQuery &&
      (state.seats[state.activeQuery.fromSeat]?.team === seat.team ||
        state.seats[state.activeQuery.toSeat]?.team === seat.team)
    ) {
      if (
        state.activeQuery.type === 'vengo' ||
        state.activeQuery.type === 'vengo_fallback'
      ) {
        state.vengoResolvedBaza = state.bazaIndex;
      }
      state.activeQuery = null;
    }

    let label = '¡Voy! (Haz primera)';
    if (action.directive === 'pasa') label = 'Juega pasando (voltea)';
    else if (action.directive === 'juega_pequeno') label = 'Juega bajo';
    else if (action.directive === 'juega_alto') label = 'Juega alto';
    else if (action.directive === 'pega_truco') label = '¡Pega Truco!';
    else if (action.directive === 'pega_truco_alto') label = '¡Pega Truco y juega alto!';
    else if (action.directive === 'pega_truco_pequeno') label = '¡Pega Truco y juega bajo!';
    else if (action.directive === 'pega_truco_pasa') label = '¡Pega Truco y pasa!';
    else if (action.directive === 'no_truco') label = 'Calma, no cantes Truco';
    else if (action.directive === 'no_envido') label = 'Calma, no envídes';
    else if (action.directive === 'ven') label = '¡Ven!';
    else if (action.directive === 'no_vengas') label = 'No vengas';

    addBubble(room, seatIdx, label, 'reply', seat.team, 'Seña al compañero');
    addLog(
      room,
      `${seat.name} (seña): "${label}"`,
      seat.team,
      seat.team,
      `${seat.name} hizo seña a su compañero.`
    );
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  // Privo de Flor (cuando un equipo lleva 21 o más puntos y tiene Flor)
  if (action.type === 'pedir_privo_flor') {
    if (state.bazaIndex !== 0 || seat.playedCards.length > 0) {
      return { ok: false, error: 'El Privo se pide en primera baza antes de jugar carta' };
    }
    if (state.scores[seat.team] < 21) {
      return { ok: false, error: 'El Privo de Flor requiere 21 o más puntos' };
    }
    const teamHasFlor = state.seats.some((s) => s.team === seat.team && !s.folded && s.hasFlor);
    if (!teamHasFlor) {
      return { ok: false, error: 'Tu equipo no tiene Flor para pedir Privo' };
    }
    if (state.pendingPrivo || state.pendingFlor || state.pendingEnvido || state.pendingTruco) {
      return { ok: false, error: 'Hay una acción o canto pendiente' };
    }

    const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
    state.pendingPrivo = {
      kind: 'flor',
      calledBySeat: seatIdx,
      calledByTeam: seat.team,
      awaitingTeam: oppTeam,
    };
    addBubble(room, seatIdx, '¡Pido Flor!', 'canto');
    addLog(room, `${seat.name} pide Flor (Ley de Privo, ${state.scores[seat.team]} pts).`, seat.team);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  // Privo de Envite (cuando un equipo llega a 23 puntos, o 22 vs 23 cantando por obligado)
  if (action.type === 'pedir_privo_envido') {
    if (state.bazaIndex !== 0 || seat.playedCards.length > 0) {
      return { ok: false, error: 'El Privo se pide en primera baza antes de jugar carta' };
    }
    const myScore = state.scores[seat.team];
    const oppScore = state.scores[seat.team === 0 ? 1 : 0];
    const isObligado = (myScore === 23 && oppScore === 22) || (myScore === 22 && oppScore === 23);
    if (myScore < 23 && !isObligado) {
      return { ok: false, error: 'El Privo de Envite requiere 23 puntos (o 22 vs 23 por obligado)' };
    }
    if (state.pendingPrivo || state.pendingFlor || state.pendingEnvido || state.pendingTruco) {
      return { ok: false, error: 'Hay una acción o canto pendiente' };
    }
    if (state.mode === '2v2') {
      const lastTeamSeat = getLastTeamPlayerInOrder(state.seats, state.manoSeat, seat.team);
      if (lastTeamSeat !== null && seatIdx !== lastTeamSeat) {
        return {
          ok: false,
          error: 'En 2v2 los envites del equipo siempre los canta el último en jugar',
        };
      }
    }

    const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
    const teamSeats = state.seats.filter((s) => s.team === seat.team && !s.folded);
    const declared =
      typeof action.enviteAmount === 'number' && action.enviteAmount > 0
        ? action.enviteAmount
        : Math.max(...teamSeats.map((s) => s.envidoPoints));

    state.pendingPrivo = {
      kind: 'envido',
      calledBySeat: seatIdx,
      calledByTeam: seat.team,
      awaitingTeam: oppTeam,
      enviteDeclared: declared,
      obligado: isObligado,
    };
    room.savedPendingPrivo = state.pendingPrivo;

    const msg = `¡Pido Privo con ${declared}!`;
    addBubble(room, seatIdx, msg, 'canto');
    addLog(
      room,
      `${seat.name} pide Privo de Envite con ${declared} pts${isObligado ? ' (Cantando por Obligado)' : ''}.`,
      seat.team
    );
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  // Responder a Privo (¡Privo y Truco!, No hay Flor, o Son buenas)
  if (action.type === 'respond_privo') {
    if (!state.pendingPrivo || state.pendingPrivo.awaitingTeam !== seat.team) {
      return { ok: false, error: 'No hay Privo pendiente para tu equipo' };
    }
    const privo = state.pendingPrivo;
    const oppTeam = privo.calledByTeam;

    if (privo.kind === 'flor') {
      if (action.response === 'no_flor') {
        state.pendingPrivo = null;
        addBubble(room, seatIdx, 'No hay Flor', 'canto');
        addLog(
          room,
          `${seat.name}: "No hay Flor". Se paga la Flor a ${state.seats[privo.calledBySeat]?.name} (+3 pts).`,
          seat.team
        );
        finishHand(room, oppTeam, 'Flor sin rival (Privo ganado)', 3);
        return { ok: true };
      }
      if (action.response === 'privo_truco') {
        state.pendingPrivo = null;
        state.acceptedFlor = {
          stake: 3,
          isFalta: false,
          calledByTeam: privo.calledByTeam,
          acceptedByTeam: privo.awaitingTeam,
          bothHaveFlor: true,
        };
        state.florResolved = true;

        // Challenge with Truco
        state.pendingTruco = {
          calledBySeat: seatIdx,
          calledByTeam: seat.team,
          awaitingTeam: oppTeam,
          responderSeat: privo.calledBySeat,
          consultedByBot: false,
          level: 1,
          acceptStake: 3,
          declineStake: 2,
        };
        addBubble(room, seatIdx, '¡Privo y Truco!', 'canto');
        addLog(
          room,
          `${seat.name}: "¡Privo y Truco!" Ambas escuadras tienen Flor. Se disputa Truco y la mejor Flor al final.`,
          seat.team
        );
        broadcastRoom(room);
        scheduleBotIfNeeded(room);
        return { ok: true };
      }
    }

    if (privo.kind === 'envido') {
      if (action.response === 'son_buenas') {
        state.pendingPrivo = null;
        room.savedPendingPrivo = null;
        addBubble(room, seatIdx, 'Son buenas', 'canto');
        addLog(
          room,
          `${seat.name}: "Son buenas". No privan el envite (+1 pt al que pidió Privo).`,
          seat.team
        );
        finishHand(room, oppTeam, 'Privo Envite (Son buenas)', 1);
        return { ok: true };
      }
      if (action.response === 'privo_truco') {
        state.pendingPrivo = null;
        // Envite is accepted at 2 pts, settled at hand end
        state.acceptedEnvido = {
          stake: 2,
          isFalta: false,
          calledByTeam: privo.calledByTeam,
          acceptedByTeam: privo.awaitingTeam,
        };
        state.envidoResolved = true;

        // Challenge with Truco
        state.pendingTruco = {
          calledBySeat: seatIdx,
          calledByTeam: seat.team,
          awaitingTeam: oppTeam,
          responderSeat: privo.calledBySeat,
          consultedByBot: false,
          level: 1,
          acceptStake: 3,
          declineStake: 2,
        };
        addBubble(room, seatIdx, '¡Privo y Truco!', 'canto');
        addLog(
          room,
          `${seat.name}: "¡Privo y Truco!" Rival priva el envite (sin revelar puntos). Truco cantado.`,
          seat.team
        );
        broadcastRoom(room);
        scheduleBotIfNeeded(room);
        return { ok: true };
      }
    }

    return { ok: false, error: 'Respuesta inválida para este Privo' };
  }


  // Flor de Entrada (Baza 1 before playing first card; once Flor is sung, ordinary Envido is cancelled)
  if (action.type === 'sing_flor_entrada') {
    if (
      !seat.hasFlor ||
      seat.florState !== 'available' ||
      seat.playedCards.length > 0 ||
      state.bazaIndex !== 0
    ) {
      return { ok: false, error: 'No puedes cantar Flor de Entrada ahora' };
    }
    seat.florState = 'sung_entrada';
    if (state.pendingEnvido || state.acceptedEnvido) {
      addLog(room, `${seat.name} canta ¡Flor! sobre el Envido.`, seat.team);
    }
    const anyFlorReservada =
      Boolean(seat.hasFlorReservada) ||
      state.seats.some((s) => Boolean(s.hasFlorReservada) && !s.folded);
    state.pendingEnvido = null;
    if (!anyFlorReservada) {
      state.acceptedEnvido = null;
    }
    state.envidoResolved = true;

    const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
    const oppHasFlor = state.seats.some(
      (s) =>
        s.team === oppTeam &&
        !s.folded &&
        s.hasFlor &&
        s.florState !== 'none' &&
        s.florState !== 'settled' &&
        s.florState !== 'burned'
    );
    const faltaPts = calculateFaltaPoints(state.scores);
    const isFalta = Boolean(action.isFalta);
    const rawEnvido = Math.max(0, Math.min(24, Math.floor(action.envidoAmount || 0)));
    const hasExtraEnvido = isFalta || rawEnvido > 0;

    const sungBubble = isFalta
      ? '¡Tengo Flor y la mía al Resto!'
      : rawEnvido === 2
        ? '¡Tengo Flor y la mía envidada!'
        : rawEnvido > 0
          ? `¡Tengo Flor y ${rawEnvido} más!`
          : '¡Flor!';

    if (state.florResolved && state.acceptedFlor) {
      state.acceptedFlor.bothHaveFlor =
        state.acceptedFlor.bothHaveFlor ||
        state.seats.some(
          (s) =>
            s.team === oppTeam &&
            !s.folded &&
            s.hasFlor &&
            (s.florState === 'sung_entrada' || s.florState === 'sung_ley')
        );
    } else if (oppHasFlor && !state.pendingFlor) {
      const envidoAmt = isFalta ? Math.max(1, faltaPts - 3) : rawEnvido;
      const currentStake = isFalta ? faltaPts : 3 + rawEnvido;
      state.pendingFlor = {
        calledBySeat: seatIdx,
        calledByTeam: seat.team,
        awaitingTeam: oppTeam,
        level: isFalta ? 3 : 1,
        currentStake,
        declineStake: 3,
        isALey: false,
        isFalta,
        extraEnvidoStake: hasExtraEnvido ? envidoAmt : undefined,
      };
    } else if (!state.pendingFlor) {
      state.acceptedFlor = {
        stake: 3,
        isFalta: false,
        calledByTeam: seat.team,
        acceptedByTeam: oppTeam,
        bothHaveFlor: false,
      };
      state.florResolved = true;
      if (room.savedPendingTruco) {
        state.pendingTruco = room.savedPendingTruco;
        room.savedPendingTruco = null;
      }
    }
    addBubble(room, seatIdx, sungBubble, 'canto');
    addLog(
      room,
      !oppHasFlor && hasExtraEnvido
        ? `${seat.name} canta ${sungBubble} (Sin otra Flor en mesa: vale 3 pts).`
        : `${seat.name} canta ${sungBubble}`,
      seat.team
    );
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  // Declarar A Ley o Más a Ley en primera baza (El Pie nunca puede salir A Ley)
  if (action.type === 'hide_flor_ley') {
    if (seatIdx === state.dealerSeat) {
      return {
        ok: false,
        error: 'El Pie nunca puede salir A Ley; si tienes Flor debes cantarla',
      };
    }
    if (state.bazaIndex !== 0 || seat.playedCards.length > 0 || seat.folded) {
      return { ok: false, error: 'Solo puedes salir A Ley antes de jugar tu primera carta' };
    }
    const oppDeclaredALey = state.seats.some(
      (s) => s.team !== seat.team && !s.folded && s.declaredALey
    );
    const isFalta = Boolean(action.isFalta);
    const rawEnvido = Math.max(0, Math.min(24, Math.floor(action.envidoAmount || 0)));
    const hasEnvido = isFalta || rawEnvido > 0;

    if (hasEnvido) {
      if (!seat.hasFlor) {
        return { ok: false, error: 'Necesitas tener Flor para envidar con Más a Ley' };
      }
      if (!oppDeclaredALey) {
        return { ok: false, error: 'El rival debe haber salido A Ley para responder Más a Ley y Envido' };
      }
    }

    seat.declaredALey = true;
    if (seat.hasFlor && seat.florState === 'available') {
      seat.florState = 'hidden_for_ley';
    }
    if (hasEnvido) {
      seat.leyEnvidoAmount = rawEnvido;
      seat.leyEnvidoIsFalta = isFalta;
    }
    if (!seat.isBot) {
      room.telemetry.humanWentALey = true;
    }

    const bubbleText = oppDeclaredALey
      ? isFalta
        ? '¡Más a Ley juego y al Resto!'
        : rawEnvido === 2
          ? '¡Más a Ley juego y Envido!'
          : rawEnvido > 0
            ? `¡Más a Ley juego y ${rawEnvido} más!`
            : '¡Más a Ley juego!'
      : '¡A Ley!';
    addBubble(room, seatIdx, bubbleText, 'canto');
    addLog(room, `${seat.name} dice ${bubbleText}`, seat.team);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  // Sing Flor (A Ley) in Baza 2 before throwing 2nd card (auto-settled unless rival ALSO has Flor)
  if (action.type === 'sing_flor_ley') {
    if (
      !seat.hasFlor ||
      seat.florState !== 'hidden_for_ley' ||
      state.bazaIndex !== 1 ||
      state.turnSeat !== seatIdx
    ) {
      return { ok: false, error: 'Solo puedes cantar Flor obligatoriamente en tu turno de la 2.ª baza' };
    }
    seat.florState = 'sung_ley';
    const anyFlorReservada =
      Boolean(seat.hasFlorReservada) ||
      state.seats.some((s) => Boolean(s.hasFlorReservada) && !s.folded);
    state.pendingEnvido = null;
    if (!anyFlorReservada) {
      state.acceptedEnvido = null;
    }
    state.envidoResolved = true;
    if (!seat.isBot) room.telemetry.humanWentALey = true;

    const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
    const prevStake = state.acceptedFlor ? state.acceptedFlor.stake : 3;
    const oppHasFlor = state.seats.some(
      (s) =>
        s.team === oppTeam &&
        !s.folded &&
        s.hasFlor &&
        s.florState !== 'none' &&
        s.florState !== 'settled' &&
        s.florState !== 'burned'
    );
    if (state.florResolved && state.acceptedFlor) {
      seat.leyEnvidoAmount = 0;
      seat.leyEnvidoIsFalta = false;
      state.acceptedFlor.bothHaveFlor =
        state.acceptedFlor.bothHaveFlor ||
        state.seats.some(
          (s) =>
            s.team === oppTeam &&
            !s.folded &&
            s.hasFlor &&
            (s.florState === 'sung_entrada' || s.florState === 'sung_ley')
        );
    } else if (oppHasFlor && !state.pendingFlor) {
      const myQueuedAmt = seat.leyEnvidoAmount || 0;
      const myQueuedFalta = Boolean(seat.leyEnvidoIsFalta);
      const oppQueuedSeat = state.seats.find(
        (s) =>
          s.team === oppTeam &&
          !s.folded &&
          s.hasFlor &&
          (Boolean(s.leyEnvidoIsFalta) || (s.leyEnvidoAmount || 0) > 0)
      );
      const faltaPts = calculateFaltaPoints(state.scores);

      if (myQueuedFalta || myQueuedAmt > 0) {
        seat.leyEnvidoAmount = 0;
        seat.leyEnvidoIsFalta = false;
        state.pendingFlor = {
          calledBySeat: seatIdx,
          calledByTeam: seat.team,
          awaitingTeam: oppTeam,
          level: myQueuedFalta ? 3 : 1,
          currentStake: myQueuedFalta ? faltaPts : prevStake + myQueuedAmt,
          declineStake: prevStake,
          isALey: true,
          isFalta: myQueuedFalta,
          extraEnvidoStake: myQueuedFalta ? Math.max(1, faltaPts - prevStake) : myQueuedAmt,
        };
      } else if (oppQueuedSeat) {
        const oppAmt = oppQueuedSeat.leyEnvidoAmount || 0;
        const oppFalta = Boolean(oppQueuedSeat.leyEnvidoIsFalta);
        oppQueuedSeat.leyEnvidoAmount = 0;
        oppQueuedSeat.leyEnvidoIsFalta = false;
        state.pendingFlor = {
          calledBySeat: oppQueuedSeat.seat,
          calledByTeam: oppTeam,
          awaitingTeam: seat.team,
          level: oppFalta ? 3 : 1,
          currentStake: oppFalta ? faltaPts : prevStake + oppAmt,
          declineStake: prevStake,
          isALey: true,
          isFalta: oppFalta,
          extraEnvidoStake: oppFalta ? Math.max(1, faltaPts - prevStake) : oppAmt,
        };
      } else {
        state.pendingFlor = {
          calledBySeat: seatIdx,
          calledByTeam: seat.team,
          awaitingTeam: oppTeam,
          level: 1,
          currentStake: prevStake,
          declineStake: prevStake,
          isALey: true,
        };
      }
    } else if (!state.pendingFlor) {
      seat.leyEnvidoAmount = 0;
      seat.leyEnvidoIsFalta = false;
      state.acceptedFlor = {
        stake: prevStake,
        isFalta: Boolean(state.acceptedFlor?.isFalta),
        calledByTeam: seat.team,
        acceptedByTeam: oppTeam,
        bothHaveFlor: false,
      };
      state.florResolved = true;
    }
    addBubble(room, seatIdx, '¡Flor!', 'canto');
    addLog(room, `${seat.name} canta ¡Flor! en la segunda baza.`, seat.team);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'accept_flor') {
    if (!state.pendingFlor || state.pendingFlor.awaitingTeam !== seat.team) {
      return { ok: false, error: 'No hay Flor pendiente' };
    }
    const teamHasFlor = state.seats.some((s) => s.team === seat.team && !s.folded && s.hasFlor);
    addBubble(
      room,
      seatIdx,
      state.pendingFlor.currentStake > 3 ? '¡Con Flor Quiero!' : teamHasFlor ? '¡Con Flor!' : '¡Flor!',
      'canto'
    );
    acceptFlorWithoutRevealing(room, seatIdx);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'decline_flor') {
    if (!state.pendingFlor || state.pendingFlor.awaitingTeam !== seat.team) {
      return { ok: false, error: 'No hay Flor pendiente' };
    }
    if (state.pendingFlor.currentStake <= 3) {
      return {
        ok: false,
        error: 'Una Flor sin envite de 3 pts se acepta o se sube; solo puedes decir «la mía es chica» si envidan la Flor',
      };
    }
    const { calledByTeam, calledBySeat, declineStake } = state.pendingFlor;
    state.florResolved = true;
    state.pendingFlor = null;
    for (const s of state.seats) {
      if (s.team === seat.team || s.seat === calledBySeat) {
        if (
          s.florState === 'hidden_for_ley' ||
          s.florState === 'available' ||
          s.florState === 'sung_entrada' ||
          s.florState === 'sung_ley'
        ) {
          s.florState = 'settled';
          s.leyEnvidoAmount = 0;
          s.leyEnvidoIsFalta = false;
        }
      }
    }
    addBubble(room, seatIdx, 'No quiero, la mía es chica', 'canto');
    addLog(
      room,
      `${seat.name}: "No quiero, la mía es chica" (+${declineStake} pts).`,
      seat.team
    );
    const matchEnded = awardPoints(room, calledByTeam, declineStake, 'Envite de Flor rechazado');
    if (matchEnded && !state.handSummary) {
      state.handSummary = {
        winnerTeam: calledByTeam,
        reason: 'Envite de Flor rechazado',
        pointsAwarded: [...room.handPointsAwarded],
        revealedEnvites: [],
      };
    }
    if (!matchEnded && room.savedPendingTruco) {
      state.pendingTruco = room.savedPendingTruco;
      room.savedPendingTruco = null;
    }
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'raise_flor') {
    if (!state.pendingFlor || state.pendingFlor.awaitingTeam !== seat.team) {
      return { ok: false, error: 'No hay Flor pendiente' };
    }
    if (!seat.hasFlor) {
      return { ok: false, error: 'Necesitas tener Flor para envidar con Flor' };
    }
    if (seat.florState === 'available' || seat.florState === 'hidden_for_ley') {
      seat.florState = state.bazaIndex === 1 ? 'sung_ley' : 'sung_entrada';
    }
    const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
    const label =
      action.level === 3 ? '¡Con Flor Quiero y al Resto!' : '¡Con Flor Quiero y Envido!';
    const newStake = action.level === 3 ? calculateFaltaPoints(state.scores) : 6;
    state.pendingFlor = {
      ...state.pendingFlor,
      calledBySeat: seatIdx,
      calledByTeam: seat.team,
      awaitingTeam: oppTeam,
      level: action.level,
      declineStake: state.pendingFlor.currentStake,
      currentStake: newStake,
      isFalta: action.level === 3,
    };
    addBubble(room, seatIdx, label, 'canto');
    addLog(room, `${seat.name} canta ${label}`, seat.team);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'raise_flor_envido') {
    if (!state.pendingFlor || state.pendingFlor.awaitingTeam !== seat.team) {
      return { ok: false, error: 'No hay Flor pendiente' };
    }
    if (!seat.hasFlor) {
      return { ok: false, error: 'Necesitas tener Flor para envidar con Flor' };
    }
    if (seat.florState === 'available' || seat.florState === 'hidden_for_ley') {
      seat.florState = state.bazaIndex === 1 ? 'sung_ley' : 'sung_entrada';
    }
    const prev = state.pendingFlor;
    const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
    const faltaPts = calculateFaltaPoints(state.scores);
    const addAmt = Math.max(1, Math.min(24, Math.floor(action.addAmount || 2)));
    const newStake = action.isFalta ? faltaPts : prev.currentStake + addAmt;
    const label = action.isFalta
      ? '¡Con Flor Quiero y al Resto!'
      : addAmt === 2
        ? '¡Con Flor Quiero y Envido!'
        : `¡Con Flor Quiero y ${addAmt} más!`;

    state.pendingFlor = {
      ...prev,
      calledBySeat: seatIdx,
      calledByTeam: seat.team,
      awaitingTeam: oppTeam,
      declineStake: prev.currentStake,
      currentStake: newStake,
      isFalta: Boolean(action.isFalta),
      extraEnvidoStake: (prev.extraEnvidoStake ?? 0) + addAmt,
    };
    addBubble(room, seatIdx, label, 'canto');
    addLog(room, `${seat.name}: ${label}`, seat.team);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  // Envido actions (blocked if anyone already sang Flor — only another Flor can envidar sobre Flor)
  if (action.type === 'call_envido') {
    const florAlreadySung =
      state.florResolved ||
      Boolean(state.pendingFlor) ||
      Boolean(state.acceptedFlor) ||
      state.seats.some((s) => s.florState === 'sung_entrada' || s.florState === 'sung_ley');
    if (florAlreadySung) {
      return {
        ok: false,
        error: 'Ya cantaron Flor; la única forma de envidar ahora es teniendo otra Flor',
      };
    }
    if (state.envidoResolved || state.pendingEnvido) {
      return { ok: false, error: 'El Envido no está disponible ahora' };
    }
    if (state.bazaIndex !== 0 || seat.playedCards.length > 0) {
      return { ok: false, error: 'El Envido solo se canta antes de jugar la primera carta' };
    }
    if (state.mode === '2v2') {
      const lastTeamSeat = getLastTeamPlayerInOrder(state.seats, state.manoSeat, seat.team);
      if (lastTeamSeat !== null && seatIdx !== lastTeamSeat) {
        return {
          ok: false,
          error: 'En 2v2 los envites del equipo siempre los canta el último en jugar',
        };
      }
    }
    // Check if interrupting a Truco call ("El Envido está primero")
    if (state.pendingTruco) {
      if (state.pendingTruco.awaitingTeam !== seat.team) {
        return { ok: false, error: 'Espera respuesta de Truco' };
      }
      room.savedPendingTruco = state.pendingTruco;
      state.pendingTruco = null;
    } else if (state.turnSeat !== seatIdx) {
      return { ok: false, error: 'No es tu turno' };
    }

    const faltaPts = calculateFaltaPoints(state.scores);
    const amount = action.isFalta
      ? faltaPts
      : Math.max(2, Math.min(24, Math.floor(action.amount || 2)));
    const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
    const label = action.isFalta
      ? '¡Falta Envido!'
      : amount === 2
        ? '¡Envido!'
        : `¡Envido ${amount}!`;

    let responderSeat =
      getLastTeamPlayerInOrder(state.seats, state.manoSeat, oppTeam) ??
      getNextSeat(seatIdx, state.seats.length);
    while (state.seats[responderSeat].team !== oppTeam || state.seats[responderSeat].folded) {
      responderSeat = getNextSeat(responderSeat, state.seats.length);
      if (responderSeat === seatIdx) break;
    }

    state.activeQuery = null;
    state.pendingEnvido = {
      calledBySeat: seatIdx,
      calledByTeam: seat.team,
      awaitingTeam: oppTeam,
      responderSeat,
      consultedByBot: false,
      currentStake: amount,
      declineStake: 1,
      isFalta: Boolean(action.isFalta),
      history: [{ seat: seatIdx, label, stake: amount }],
      deferredToPartnerBySeat: null,
    };

    if (!seat.isBot) {
      room.telemetry.humanCalledEnvido = true;
      if (amount > 2 || action.isFalta) room.telemetry.humanUsedCustomEnvido = true;
    }

    addBubble(room, seatIdx, label, 'canto');
    addLog(room, `${seat.name} canta ${label}`, seat.team);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'defer_envido_to_partner') {
    if (!state.pendingEnvido || state.pendingEnvido.awaitingTeam !== seat.team) {
      return { ok: false, error: 'No hay Envido pendiente' };
    }
    if (state.mode !== '2v2') return { ok: false, error: 'Solo en 2v2' };
    if (seat.hasFlor && seat.florState === 'available' && seatIdx !== state.dealerSeat) {
      seat.florState = 'hidden_for_ley';
      if (!seat.isBot) room.telemetry.humanWentALey = true;
    }
    state.pendingEnvido.deferredToPartnerBySeat = seatIdx;
    addBubble(room, seatIdx, 'Define mi compañero', 'canto');
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'accept_envido') {
    if (!state.pendingEnvido || state.pendingEnvido.awaitingTeam !== seat.team) {
      return { ok: false, error: 'No hay Envido pendiente para tu equipo' };
    }
    const expectedResponder =
      state.pendingEnvido.deferredToPartnerBySeat !== null &&
      state.pendingEnvido.deferredToPartnerBySeat !== undefined
        ? getPartnerSeat(state.pendingEnvido.deferredToPartnerBySeat, state.seats.length)
        : state.pendingEnvido.responderSeat;
    if (
      state.mode === '2v2' &&
      expectedResponder !== undefined &&
      expectedResponder !== null &&
      !state.seats[expectedResponder]?.folded &&
      seatIdx !== expectedResponder
    ) {
      return {
        ok: false,
        error: `El envite del equipo lo responde ${state.seats[expectedResponder]?.name || 'el último en jugar'}`,
      };
    }
    addBubble(room, seatIdx, '¡Quiero!', 'canto');
    acceptEnvidoWithoutRevealing(room, seatIdx);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'decline_envido') {
    if (!state.pendingEnvido || state.pendingEnvido.awaitingTeam !== seat.team) {
      return { ok: false, error: 'No hay Envido pendiente para tu equipo' };
    }
    const expectedResponder =
      state.pendingEnvido.deferredToPartnerBySeat !== null &&
      state.pendingEnvido.deferredToPartnerBySeat !== undefined
        ? getPartnerSeat(state.pendingEnvido.deferredToPartnerBySeat, state.seats.length)
        : state.pendingEnvido.responderSeat;
    if (
      state.mode === '2v2' &&
      expectedResponder !== undefined &&
      expectedResponder !== null &&
      !state.seats[expectedResponder]?.folded &&
      seatIdx !== expectedResponder
    ) {
      return {
        ok: false,
        error: `El envite del equipo lo responde ${state.seats[expectedResponder]?.name || 'el último en jugar'}`,
      };
    }
    // Non-Pie player with Flor declining Envido in Baza 1 reserves Flor A Ley; El Pie cannot go A Ley
    if (seat.hasFlor && seat.florState === 'available' && seatIdx !== state.dealerSeat) {
      seat.florState = 'hidden_for_ley';
      if (!seat.isBot) room.telemetry.humanWentALey = true;
    }
    const { calledByTeam, declineStake } = state.pendingEnvido;
    state.envidoResolved = true;
    state.pendingEnvido = null;
    state.activeQuery = null;

    addBubble(room, seatIdx, 'No quiero', 'canto');
    const matchEnded = awardPoints(room, calledByTeam, declineStake, 'Envido rechazado');
    if (matchEnded && !state.handSummary) {
      state.handSummary = {
        winnerTeam: calledByTeam,
        reason: 'Envido rechazado',
        pointsAwarded: [...room.handPointsAwarded],
        revealedEnvites: [],
      };
    }

    if (!matchEnded && room.savedPendingTruco) {
      state.pendingTruco = room.savedPendingTruco;
      room.savedPendingTruco = null;
    }

    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'raise_envido') {
    if (!state.pendingEnvido || state.pendingEnvido.awaitingTeam !== seat.team) {
      return { ok: false, error: 'No hay Envido pendiente' };
    }
    const expectedResponder =
      state.pendingEnvido.deferredToPartnerBySeat !== null &&
      state.pendingEnvido.deferredToPartnerBySeat !== undefined
        ? getPartnerSeat(state.pendingEnvido.deferredToPartnerBySeat, state.seats.length)
        : state.pendingEnvido.responderSeat;
    if (
      state.mode === '2v2' &&
      expectedResponder !== undefined &&
      expectedResponder !== null &&
      !state.seats[expectedResponder]?.folded &&
      seatIdx !== expectedResponder
    ) {
      return {
        ok: false,
        error: `El envite del equipo lo responde ${state.seats[expectedResponder]?.name || 'el último en jugar'}`,
      };
    }
    const prev = state.pendingEnvido;
    const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
    const faltaPts = calculateFaltaPoints(state.scores);
    const addAmt = Math.max(1, Math.min(24, Math.floor(action.addAmount || 2)));
    const newStake = action.isFalta ? faltaPts : prev.currentStake + addAmt;
    const label = action.isFalta
      ? '¡Falta Envido!'
      : addAmt === 2
        ? '¡Quiero y Envido!'
        : `¡Quiero y ${addAmt} más!`;


    let responderSeat =
      getLastTeamPlayerInOrder(state.seats, state.manoSeat, oppTeam) ??
      getNextSeat(seatIdx, state.seats.length);
    while (state.seats[responderSeat].team !== oppTeam || state.seats[responderSeat].folded) {
      responderSeat = getNextSeat(responderSeat, state.seats.length);
      if (responderSeat === seatIdx) break;
    }

    state.activeQuery = null;
    state.pendingEnvido = {
      calledBySeat: seatIdx,
      calledByTeam: seat.team,
      awaitingTeam: oppTeam,
      responderSeat,
      consultedByBot: false,
      currentStake: newStake,
      declineStake: prev.currentStake,
      isFalta: Boolean(action.isFalta),
      history: [...prev.history, { seat: seatIdx, label, stake: newStake }],
      deferredToPartnerBySeat: null,
    };

    if (!seat.isBot) {
      room.telemetry.humanCalledEnvido = true;
      room.telemetry.humanUsedCustomEnvido = true;
    }

    addBubble(room, seatIdx, label, 'canto');
    addLog(room, `${seat.name}: ${label} (Total: ${newStake} pts)`, seat.team);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  // Truco actions
  if (action.type === 'call_truco') {
    if (state.pendingTruco || state.pendingEnvido || state.pendingFlor) {
      return { ok: false, error: 'Resuelve la apuesta actual primero' };
    }
    if (state.turnSeat !== seatIdx) {
      return { ok: false, error: 'Solo puedes cantar en tu turno' };
    }
    if (state.trucoLevel >= 4) {
      return { ok: false, error: 'Ya está en el máximo nivel' };
    }
    if (state.trucoLevel > 0 && state.trucoOwnerTeam !== seat.team) {
      return { ok: false, error: 'El rival tiene el quiero para subir' };
    }

    const nextLevel = (state.trucoLevel + 1) as 1 | 2 | 3 | 4;
    const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
    const label = getTrucoLabel(nextLevel);
    let responderSeat = getNextSeat(seatIdx, state.seats.length);
    while (state.seats[responderSeat].team !== oppTeam || state.seats[responderSeat].folded) {
      responderSeat = getNextSeat(responderSeat, state.seats.length);
      if (responderSeat === seatIdx) break;
    }

    state.activeQuery = null;
    state.pendingTruco = {
      calledBySeat: seatIdx,
      calledByTeam: seat.team,
      awaitingTeam: oppTeam,
      responderSeat,
      consultedByBot: false,
      level: nextLevel,
      acceptStake: getTrucoAcceptPoints(nextLevel, state.scores),
      declineStake: getTrucoDeclinePoints(nextLevel),
    };

    if (!seat.isBot) {
      room.telemetry.humanCalledTruco = true;
    }

    const dir = state.teamDirectives[seat.team];
    if (dir === 'pega_truco') state.teamDirectives[seat.team] = null;
    else if (dir === 'pega_truco_alto') state.teamDirectives[seat.team] = 'juega_alto';
    else if (dir === 'pega_truco_pequeno') state.teamDirectives[seat.team] = 'juega_pequeno';
    else if (dir === 'pega_truco_pasa') state.teamDirectives[seat.team] = 'pasa';

    addBubble(room, seatIdx, `¡${label}!`, 'canto');
    addLog(room, `${seat.name} canta ¡${label}!`, seat.team);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'accept_truco') {
    if (!state.pendingTruco || state.pendingTruco.awaitingTeam !== seat.team) {
      return { ok: false, error: 'No hay Truco pendiente para tu equipo' };
    }
    const pending = state.pendingTruco;
    const shouldAdvanceTapada = Boolean(state.pendingBaza2TapadaResolution);
    state.trucoLevel = pending.level;
    state.trucoOwnerTeam = seat.team; // Accepting team now owns "el quiero"
    state.pendingTruco = null;
    state.pendingBaza2TapadaResolution = false;
    state.activeQuery = null;

    addBubble(room, seatIdx, '¡Quiero!', 'canto');
    addLog(
      room,
      `${seat.name} acepta el ${getTrucoLabel(pending.level)} (${pending.acceptStake} pts en juego).`,
      seat.team
    );
    if (shouldAdvanceTapada) {
      advanceTurnAfterCardPlay(room);
    }
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'decline_truco') {
    if (!state.pendingTruco || state.pendingTruco.awaitingTeam !== seat.team) {
      return { ok: false, error: 'No hay Truco pendiente' };
    }
    const pending = state.pendingTruco;
    const wasTapadaTrucoDeclined = Boolean(state.pendingBaza2TapadaResolution);
    state.pendingTruco = null;
    state.pendingBaza2TapadaResolution = false;
    state.activeQuery = null;
    addBubble(room, seatIdx, 'No quiero', 'canto');

    if (room.savedPendingPrivo && room.savedPendingPrivo.kind === 'envido') {
      const privo = room.savedPendingPrivo;
      room.savedPendingPrivo = null;
      const declared = privo.enviteDeclared ?? 0;
      const rivalSeats = state.seats.filter((s) => s.team === pending.calledByTeam);
      const rivalMaxEnvido = Math.max(...rivalSeats.map((s) => s.envidoPoints));
      const rivalHasFlor = rivalSeats.some((s) => s.hasFlor);

      if (rivalHasFlor || rivalMaxEnvido > declared) {
        addLog(
          room,
          `Se comprobó el envite rival (${rivalHasFlor ? 'Flor' : `${rivalMaxEnvido} pts`} > ${declared} pts). Se pagan 2 pts al adversario.`,
          pending.calledByTeam
        );
        finishHand(
          room,
          pending.calledByTeam,
          'Privo Truco rechazado (Envite superior comprobado)',
          2,
          !wasTapadaTrucoDeclined
        );
      } else {
        addLog(
          room,
          `¡Farol de Privo descubierto! El rival tenía ${rivalMaxEnvido} pts (no mataba ${declared} pts). Se otorga 1 pt a ${seat.name}.`,
          seat.team
        );
        finishHand(
          room,
          seat.team,
          'Farol de Privo descubierto (no mataba el envite)',
          1,
          !wasTapadaTrucoDeclined
        );
      }
      return { ok: true };
    }

    finishHand(
      room,
      pending.calledByTeam,
      `${getTrucoLabel(pending.level)} rechazado`,
      pending.declineStake,
      !wasTapadaTrucoDeclined
    );
    return { ok: true };
  }

  if (action.type === 'raise_truco') {
    if (!state.pendingTruco || state.pendingTruco.awaitingTeam !== seat.team) {
      return { ok: false, error: 'No hay Truco pendiente' };
    }
    if (state.pendingTruco.level >= 4) {
      return { ok: false, error: 'Máximo nivel alcanzado' };
    }
    const nextLevel = (state.pendingTruco.level + 1) as 1 | 2 | 3 | 4;
    const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
    const label = getTrucoLabel(nextLevel);

    state.trucoLevel = state.pendingTruco.level;
    let responderSeat = getNextSeat(seatIdx, state.seats.length);
    while (state.seats[responderSeat].team !== oppTeam || state.seats[responderSeat].folded) {
      responderSeat = getNextSeat(responderSeat, state.seats.length);
      if (responderSeat === seatIdx) break;
    }
    state.activeQuery = null;
    state.pendingTruco = {
      calledBySeat: seatIdx,
      calledByTeam: seat.team,
      awaitingTeam: oppTeam,
      responderSeat,
      consultedByBot: false,
      level: nextLevel,
      acceptStake: getTrucoAcceptPoints(nextLevel, state.scores),
      declineStake: getTrucoDeclinePoints(nextLevel),
    };

    if (!seat.isBot) {
      room.telemetry.humanCalledTruco = true;
    }

    const dir = state.teamDirectives[seat.team];
    if (dir === 'pega_truco') state.teamDirectives[seat.team] = null;
    else if (dir === 'pega_truco_alto') state.teamDirectives[seat.team] = 'juega_alto';
    else if (dir === 'pega_truco_pequeno') state.teamDirectives[seat.team] = 'juega_pequeno';
    else if (dir === 'pega_truco_pasa') state.teamDirectives[seat.team] = 'pasa';

    const bubbleText = nextLevel === 4 ? '¡Quiero y la Falta!' : `¡Quiero y ${label}!`;
    addBubble(room, seatIdx, bubbleText, 'canto');
    addLog(room, `${seat.name}: "${bubbleText}"`, seat.team);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }


  if (action.type === 'fold_mazo') {
    if (state.pendingEnvido || state.pendingFlor || state.pendingTruco || state.pendingPrivo) {
      return { ok: false, error: 'Responde al canto pendiente primero' };
    }
    seat.folded = true;
    if (
      state.activeQuery &&
      (state.activeQuery.fromSeat === seatIdx || state.activeQuery.toSeat === seatIdx)
    ) {
      state.activeQuery = null;
    }
    addBubble(room, seatIdx, 'Me voy al mazo', 'canto');
    addLog(room, `${seat.name} se va al mazo.`, seat.team);

    const teamAlive = state.seats.some((s) => s.team === seat.team && !s.folded);
    if (!teamAlive) {
      const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
      const pts = getTrucoAcceptPoints(state.trucoLevel, state.scores);
      finishHand(room, oppTeam, 'Equipo se fue al mazo', pts, false);
      return { ok: true };
    }

    const unfoldedSeats = state.seats.filter((s) => !s.folded);
    const allUnfoldedPlayed =
      unfoldedSeats.length > 0 &&
      unfoldedSeats.every((s) => state.currentBazaCards.some((c) => c.seat === s.seat));
    if (allUnfoldedPlayed) {
      advanceTurnAfterCardPlay(room);
      broadcastRoom(room);
      scheduleBotIfNeeded(room);
      return { ok: true };
    }

    if (state.turnSeat === seatIdx) {
      let next = getNextSeat(state.turnSeat, state.seats.length);
      while (state.seats[next].folded) {
        next = getNextSeat(next, state.seats.length);
      }
      state.turnSeat = next;
    }
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'play_card') {
    if (state.pendingEnvido || state.pendingFlor || state.pendingTruco || state.pendingPrivo) {
      return { ok: false, error: 'Hay un canto pendiente por responder' };
    }
    if (state.turnSeat !== seatIdx) {
      return { ok: false, error: 'No es tu turno' };
    }

    // If player reserved Flor A Ley in Baza 1 and plays their 2nd card WITHOUT singing Flor first -> BURN it (unless Flor Reservada Perico+Perica!)
    if (state.bazaIndex === 1 && seat.florState === 'hidden_for_ley' && !seat.hasFlorReservada) {
      seat.florState = 'burned';
      seat.hasFlor = false;
      seat.leyEnvidoAmount = 0;
      seat.leyEnvidoIsFalta = false;
      addLog(
        room,
        `${seat.name} jugó su 2.ª carta sin cantar la Flor guardada: ¡Flor quemada, no se paga!`,
        seat.team,
        seat.team,
        `${seat.name} jugó su 2.ª carta.`
      );
    }

    const cardIndex = seat.hand.findIndex((c) => c.id === action.cardId);
    if (cardIndex === -1) {
      return { ok: false, error: 'Carta no encontrada en tu mano' };
    }

    // If player had Flor in Baza 1 and plays their 1st card without singing it:
    // El Pie cannot go A Ley (if un-sung, Flor burns unless Flor Reservada Perico+Perica); non-Pie enters Salir a Ley.
    if (
      state.bazaIndex === 0 &&
      seat.playedCards.length === 0 &&
      seat.florState === 'available'
    ) {
      if (seatIdx === state.dealerSeat) {
        if (!seat.hasFlorReservada) {
          seat.florState = 'burned';
          seat.hasFlor = false;
          seat.leyEnvidoAmount = 0;
          seat.leyEnvidoIsFalta = false;
        }
      } else {
        seat.florState = 'hidden_for_ley';
        if (!seat.isBot) room.telemetry.humanWentALey = true;
      }
    }

    const isTapada = Boolean(action.tapada);
    const wantsTrucoWithTapada = Boolean(action.callTruco);
    const activePlayersCount = state.seats.filter((s) => !s.folded).length;

    if (isTapada) {
      if (state.bazaIndex !== 1 || state.currentBazaCards.length !== activePlayersCount - 1) {
        return {
          ok: false,
          error: 'La carta tapada solo puede jugarse como última carta de la 2.ª ronda',
        };
      }
    }

    if (wantsTrucoWithTapada) {
      if (!isTapada) {
        return { ok: false, error: 'Solo se canta junto con una carta tapada' };
      }
      if (state.trucoLevel >= 4) {
        return { ok: false, error: 'Ya está en el máximo nivel de Truco' };
      }
      if (state.trucoLevel > 0 && state.trucoOwnerTeam !== seat.team) {
        return { ok: false, error: 'El rival tiene el quiero para subir el Truco' };
      }
    }

    const isFaceDown = !isTapada && Boolean(action.faceDown);
    if (isFaceDown && (state.bazaIndex === 0 || seat.playedCards.length === 0)) {
      return {
        ok: false,
        error: 'La primera carta siempre debe jugarse visible; solo la 2.ª y 3.ª carta pueden jugarse volteadas',
      };
    }
    if (isFaceDown && state.bazaIndex === 1 && state.bazaWinners[0] === 'parda') {
      return {
        ok: false,
        error: 'En primera parda se debe jugar arriba la carta mayor visible (no se puede voltear)',
      };
    }

    const [playedCard] = seat.hand.splice(cardIndex, 1);

    const entry: PlayedCard = {
      seat: seatIdx,
      team: seat.team,
      card: playedCard,
      faceDown: isFaceDown,
      tapada: isTapada,
      tapadaRevealed: false,
      bazaIndex: state.bazaIndex,
    };
    seat.playedCards.push(entry);
    state.currentBazaCards.push(entry);
    state.allBazasCards[state.bazaIndex].push(entry);

    if (seat.isBot && botSayText) {
      if (botSayText === 'No tengo nada' || botSayText === 'Tengo que ir') {
        addBubble(room, seatIdx, botSayText, 'reply', seat.team, 'Seña al compañero');
        addLog(
          room,
          `${seat.name} (seña): "${botSayText}"`,
          seat.team,
          seat.team,
          `${seat.name} hizo seña a su compañero.`
        );
      } else {
        addBubble(room, seatIdx, botSayText, 'reply');
        addLog(room, `${seat.name}: "${botSayText}"`, seat.team);
      }
    }

    if (
      state.activeQuery?.type === 'vengo' ||
      (state.activeQuery?.type === 'juego' && state.activeQuery.answerText && !state.pendingTruco)
    ) {
      state.activeQuery = null;
    }

    if (isFaceDown) {
      addLog(room, `${seat.name} juega una carta volteada (vale 0).`, seat.team);
    } else if (isTapada && wantsTrucoWithTapada) {
      const nextLevel = (state.trucoLevel + 1) as 1 | 2 | 3 | 4;
      const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
      const label = getTrucoLabel(nextLevel);
      let responderSeat = getNextSeat(seatIdx, state.seats.length);
      while (state.seats[responderSeat].team !== oppTeam || state.seats[responderSeat].folded) {
        responderSeat = getNextSeat(responderSeat, state.seats.length);
        if (responderSeat === seatIdx) break;
      }

      state.activeQuery = null;
      state.pendingBaza2TapadaResolution = true;
      state.pendingTruco = {
        calledBySeat: seatIdx,
        calledByTeam: seat.team,
        awaitingTeam: oppTeam,
        responderSeat,
        consultedByBot: false,
        level: nextLevel,
        acceptStake: getTrucoAcceptPoints(nextLevel, state.scores),
        declineStake: getTrucoDeclinePoints(nextLevel),
      };

      if (!seat.isBot) {
        room.telemetry.humanCalledTruco = true;
      }

      const dir = state.teamDirectives[seat.team];
      if (dir === 'pega_truco') state.teamDirectives[seat.team] = null;
      else if (dir === 'pega_truco_alto') state.teamDirectives[seat.team] = 'juega_alto';
      else if (dir === 'pega_truco_pequeno') state.teamDirectives[seat.team] = 'juega_pequeno';
      else if (dir === 'pega_truco_pasa') state.teamDirectives[seat.team] = 'pasa';

      addBubble(room, seatIdx, `Tapada y ¡${label}!`, 'canto');
      addLog(
        room,
        `${seat.name} juega carta tapada en 2.ª y canta ¡${label}!`,
        seat.team
      );
      broadcastRoom(room);
      scheduleBotIfNeeded(room);
      return { ok: true };
    } else if (isTapada) {
      addBubble(room, seatIdx, 'Tapada', 'canto');
      addLog(room, `${seat.name} juega su última carta de 2.ª tapada.`, seat.team);
    }

    advanceTurnAfterCardPlay(room);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  return { ok: false, error: 'Acción desconocida' };
}

/**
 * Sanitize state per user so hidden hands, face-down (pasando), and unrevealed tapada cards are NEVER leaked to opponents.
 */
export function sanitizeStateForUser(
  state: TrucoGameState,
  viewerUserId: string
): TrucoGameState {
  const maskedCard = (idx: number): Card => ({
    id: `hidden_${idx}`,
    suit: 'oros',
    rank: 1,
  });

  const viewerSeat = state.seats.find((s) => s.id === viewerUserId);
  const viewerTeam = viewerSeat?.team ?? null;

  // Never leak face-down cards to rivals, and NEVER leak unrevealed tapada cards to ANYONE (white card until revealed)
  const maskPlayedEntry = (p: PlayedCard, idx: number): PlayedCard => {
    const isHiddenToViewer =
      (p.faceDown && state.seats[p.seat]?.id !== viewerUserId) ||
      Boolean(p.tapada && !p.tapadaRevealed);
    if (!isHiddenToViewer) {
      return p;
    }
    return {
      ...p,
      card: maskedCard(idx),
    };
  };

  const sanitizedSeats = state.seats.map((seat) => {
    const isSelf = seat.id === viewerUserId;
    if (isSelf) {
      return {
        ...seat,
        playedCards: seat.playedCards.map((p, idx) => maskPlayedEntry(p, idx)),
      };
    }

    return {
      ...seat,
      hand: seat.hand.map((_, idx) => maskedCard(idx)),
      playedCards: seat.playedCards.map((p, idx) => maskPlayedEntry(p, idx)),
      peekedPartnerCard: null,
      envidoPoints: 0,
      florPoints: 0,
      leyEnvidoAmount: 0,
      leyEnvidoIsFalta: false,
      hasFlorReservada: false,
      hasFlor:
        seat.florState === 'sung_entrada' || seat.florState === 'sung_ley'
          ? seat.hasFlor
          : false,
      florState:
        seat.florState === 'hidden_for_ley' || seat.florState === 'available'
          ? 'none'
          : seat.florState,
    };
  });

  // Keep 2v2 Envido & Truco query answers private to teammates; rivals only see that a reply happened
  const sanitizedBubbles = state.bubbles.map((b) => {
    if (b.privateForTeam !== undefined && b.privateForTeam !== viewerTeam) {
      return {
        seat: b.seat,
        playerName: b.playerName,
        text: b.publicText || 'Respondió al compañero',
        kind: b.kind,
        timestamp: b.timestamp,
      };
    }
    const { privateForTeam: _p, publicText: _pub, ...clean } = b;
    return clean;
  });

  const sanitizedLogs = state.logs.map((l) => {
    if (l.privateForTeam !== undefined && l.privateForTeam !== viewerTeam) {
      return {
        id: l.id,
        text: l.publicText || 'Hubo una respuesta privada entre compañeros.',
        team: l.team,
        timestamp: l.timestamp,
      };
    }
    const { privateForTeam: _p, publicText: _pub, ...clean } = l;
    return clean;
  });

  let sanitizedQuery = state.activeQuery;
  if (sanitizedQuery) {
    const queryTeam = state.seats[sanitizedQuery.fromSeat]?.team;
    if (viewerTeam !== queryTeam) {
      sanitizedQuery = null;
    }
  }

  return {
    ...state,
    seats: sanitizedSeats,
    bubbles: sanitizedBubbles,
    logs: sanitizedLogs,
    activeQuery: sanitizedQuery,
    teamDirectives: [
      viewerTeam === 0 ? state.teamDirectives[0] : null,
      viewerTeam === 1 ? state.teamDirectives[1] : null,
    ],
    currentBazaCards: state.currentBazaCards.map((p, idx) => maskPlayedEntry(p, idx)),
    allBazasCards: state.allBazasCards.map((baza) =>
      baza.map((p, idx) => maskPlayedEntry(p, idx))
    ),
  };
}

export function broadcastRoom(room: InternalRoom) {
  for (const [userId, sockets] of room.clients.entries()) {
    const payload = JSON.stringify({
      type: 'state_update',
      state: sanitizeStateForUser(room.state, userId),
      partnerProfile: getPartnerProfile(userId, ''),
    });
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }
}
