import { WebSocket } from 'ws';
import {
  calculateEnvido,
  calculateFaltaPoints,
  calculateFlorPoints,
  createSpanishDeck,
  getNextSeat,
  getPartnerSeat,
  getPlayedCardPower,
  getSeatOrderFromMano,
  getTeamForSeat,
  hasFlor,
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
  PlayedCard,
  PlayerAction,
  PlayerSeat,
  QueryType,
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
import { getPartnerProfile, savePartnerProfile } from './profileStore.ts';

interface InternalRoom {
  state: TrucoGameState;
  savedPendingTruco: TrucoGameState['pendingTruco'];
  handPointsAwarded: Array<{ team: TeamId; label: string; points: number }>;
  telemetry: HandTelemetry;
  clients: Map<string, Set<WebSocket>>;
  botTimer: NodeJS.Timeout | null;
  peekTimer: NodeJS.Timeout | null;
  queryWaitUntil: number;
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

const BOT_NAMES = ['Catire IA', 'Chamo Bot', 'Guayoyo IA', 'Maracucho Bot'];

function createInitialSeats(mode: GameMode, host: KingsUser, fillWithBots: boolean): PlayerSeat[] {
  const count = mode === '1v1' ? 2 : 4;
  const seats: PlayerSeat[] = [];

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
        envidoPoints: 0,
        florPoints: 0,
        folded: false,
      });
    } else if (fillWithBots) {
      seats.push({
        seat: i,
        team,
        id: `bot_${i}_${makeId('b')}`,
        name: BOT_NAMES[(i - 1) % BOT_NAMES.length],
        isBot: true,
        connected: true,
        hand: [],
        playedCards: [],
        peekedPartnerCard: null,
        hasFlor: false,
        florState: 'none',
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
    florResolved: false,
    pendingFlor: null,
    trucoLevel: 0,
    trucoOwnerTeam: null,
    pendingTruco: null,
    activeQuery: null,
    teamDirectives: [null, null],
    bubbles: [],
    logs: [],
    handSummary: null,
    matchWinnerTeam: null,
    handNumber: 0,
    peekReadySeats: [],
  };

  const room: InternalRoom = {
    state,
    savedPendingTruco: null,
    handPointsAwarded: [],
    telemetry: createEmptyTelemetry(),
    clients: new Map(),
    botTimer: null,
    peekTimer: null,
    queryWaitUntil: 0,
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


export function attachSocket(roomId: string, user: KingsUser, ws: WebSocket): InternalRoom | null {
  const room = findRoomByCodeOrId(roomId);
  if (!room) return null;

  if (!room.clients.has(user.id)) {
    room.clients.set(user.id, new Set());
  }
  room.clients.get(user.id)!.add(ws);

  // Mark connected if seated
  const existingSeat = room.state.seats.find((s) => s.id === user.id);
  if (existingSeat) {
    existingSeat.connected = true;
  } else {
    // Auto-seat into first empty seat if in lobby or open seat exists
    const emptySeat = room.state.seats.find((s) => s.id === '');
    if (emptySeat) {
      emptySeat.id = user.id;
      emptySeat.name = user.name;
      emptySeat.isBot = false;
      emptySeat.connected = true;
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
      broadcastRoom(room);
      broadcastLobbyRooms();
    }
  }
}

function addLog(room: InternalRoom, text: string, team?: TeamId) {
  room.state.logs = [
    ...room.state.logs.slice(-28),
    { id: makeId('log'), text, team, timestamp: Date.now() },
  ];
}

function addBubble(
  room: InternalRoom,
  seat: number,
  text: string,
  kind: 'canto' | 'query' | 'reply' | 'system' = 'canto'
) {
  const playerName = room.state.seats[seat]?.name || `Jugador ${seat + 1}`;
  const now = Date.now();
  // Keep only recent bubbles (last 6)
  room.state.bubbles = [
    ...room.state.bubbles.filter((b) => b.seat !== seat && now - b.timestamp < 9000),
    { seat, playerName, text, kind, timestamp: now },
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

  // Update matches_played / matches_won in PartnerProfile for human players with bot partners
  for (const seat of room.state.seats) {
    if (!seat.isBot && seat.id) {
      const profile = getPartnerProfile(seat.id, `${seat.id}@kings.hub`);
      profile.matches_played += 1;
      if (seat.team === winnerTeam) {
        profile.matches_won += 1;
      }
      savePartnerProfile(profile);
    }
  }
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
  state.florResolved = false;
  state.pendingFlor = null;
  state.trucoLevel = 0;
  state.trucoOwnerTeam = null;
  state.pendingTruco = null;
  state.activeQuery = null;
  state.teamDirectives = [null, null];
  state.bubbles = [];
  state.handSummary = null;
  state.peekReadySeats = [];

  room.savedPendingTruco = null;
  room.handPointsAwarded = [];
  room.telemetry = createEmptyTelemetry();
  room.queryWaitUntil = 0;

  const deck = shuffleDeck(createSpanishDeck());
  let cursor = 0;

  for (const seat of state.seats) {
    seat.hand = [deck[cursor++], deck[cursor++], deck[cursor++]];
    seat.playedCards = [];
    seat.folded = false;
    seat.peekedPartnerCard = null;
  }

  state.vira = deck[cursor++];
  state.deckRemaining = deck.length - cursor;

  // Compute Envido, Flor, and 2v2 partner first-card peek
  for (const seat of state.seats) {
    seat.envidoPoints = calculateEnvido(seat.hand, state.vira);
    seat.hasFlor = hasFlor(seat.hand, state.vira);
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
  if (level === 2) return 2;
  if (level === 3) return 3;
  if (level === 4) return 9;
  return 1;
}

function getTrucoAcceptPoints(level: TrucoLevel, scores: [number, number]): number {
  if (level === 0) return 1;
  if (level === 1) return 2;
  if (level === 2) return 3;
  if (level === 3) return 9;
  // Vale Juego / Partido -> enough to reach 24
  return Math.max(1, 24 - Math.min(scores[0], scores[1]));
}

function getTrucoLabel(level: TrucoLevel): string {
  if (level === 1) return 'Truco';
  if (level === 2) return 'Retruco';
  if (level === 3) return 'Vale Nueve';
  if (level === 4) return 'Vale Juego';
  return 'Truco';
}

function finishHand(room: InternalRoom, winnerTeam: TeamId, reason: string, trucoPoints: number) {
  clearRoomTimers(room);
  const { state } = room;

  const matchEnded = awardPoints(room, winnerTeam, trucoPoints, reason);

  const revealedHands = state.seats.map((s) => ({
    seat: s.seat,
    name: s.name,
    team: s.team,
    cards: [...s.playedCards.map((p) => p.card), ...s.hand],
    envidoPoints: s.envidoPoints,
    hasFlor: s.hasFlor,
  }));

  state.handSummary = {
    winnerTeam,
    reason,
    pointsAwarded: [...room.handPointsAwarded],
    revealedHands,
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

function resolveEnvidoContest(room: InternalRoom) {
  const { state } = room;
  const pending = state.pendingEnvido;
  if (!pending) return;

  const order = getSeatOrderFromMano(state.manoSeat, state.seats.length);
  let bestScore = -1;
  let winnerSeat = state.manoSeat;
  let winnerTeam: TeamId = getTeamForSeat(state.manoSeat);

  for (const seatIdx of order) {
    const seat = state.seats[seatIdx];
    if (seat.folded) continue;
    // Players hiding Flor A Ley do not expose their cards/score for Envido if partner disputed it
    if (seat.florState === 'hidden_for_ley') {
      continue;
    }
    if (seat.envidoPoints > bestScore) {
      bestScore = seat.envidoPoints;
      winnerSeat = seatIdx;
      winnerTeam = seat.team;
    }
  }

  state.envidoResolved = true;
  state.pendingEnvido = null;

  const points = pending.isFalta
    ? calculateFaltaPoints(state.scores)
    : pending.currentStake;

  addBubble(
    room,
    winnerSeat,
    `¡${bestScore} de Envido!`,
    'system'
  );
  const matchEnded = awardPoints(
    room,
    winnerTeam,
    points,
    `Envido (${bestScore} pts)`
  );

  // Restore Truco if Envido interrupted a Truco call ("El Envido está primero")
  if (!matchEnded && room.savedPendingTruco) {
    state.pendingTruco = room.savedPendingTruco;
    room.savedPendingTruco = null;
  }
}

function resolveFlorContest(room: InternalRoom) {
  const { state } = room;
  const pending = state.pendingFlor;
  if (!pending) return;

  const order = getSeatOrderFromMano(state.manoSeat, state.seats.length);
  let bestFlor = -1;
  let winnerSeat = pending.calledBySeat;
  let winnerTeam: TeamId = pending.calledByTeam;

  for (const seatIdx of order) {
    const seat = state.seats[seatIdx];
    if (
      seat.hasFlor &&
      (seat.florState === 'sung_entrada' ||
        seat.florState === 'sung_ley' ||
        seat.florState === 'available' ||
        seat.florState === 'hidden_for_ley')
    ) {
      if (seat.florPoints > bestFlor) {
        bestFlor = seat.florPoints;
        winnerSeat = seatIdx;
        winnerTeam = seat.team;
      }
    }
  }

  // Mark all flor players resolved
  for (const seat of state.seats) {
    if (seat.florState === 'available' && !pending.isALey) {
      // Only mark those who spoke; actually if someone sang Flor in Baza 1 and opponent didn't have it, Flor resolved
    }
  }

  state.florResolved = true;
  state.pendingFlor = null;

  const pts =
    pending.level === 3
      ? calculateFaltaPoints(state.scores)
      : pending.currentStake;

  addBubble(room, winnerSeat, `¡Flor ganadora (${bestFlor})!`, 'system');
  const matchEnded = awardPoints(
    room,
    winnerTeam,
    pts,
    pending.isALey ? `Flor A Ley (${bestFlor})` : `Flor (${bestFlor})`
  );

  if (!matchEnded && room.savedPendingTruco) {
    state.pendingTruco = room.savedPendingTruco;
    room.savedPendingTruco = null;
  }
}

function advanceTurnAfterCardPlay(room: InternalRoom) {
  const { state } = room;
  const activePlayersCount = state.seats.filter((s) => !s.folded).length;

  if (state.currentBazaCards.length >= activePlayersCount) {
    // Baza completed!
    const bazaWinner = resolveBazaWinner(state.currentBazaCards, state.vira);
    state.bazaWinners.push(bazaWinner);

    const manoTeam = getTeamForSeat(state.manoSeat);
    const handWinner = resolveTrucoHandWinner(state.bazaWinners, manoTeam);

    if (bazaWinner === 'parda') {
      addLog(room, `Baza ${state.bazaIndex + 1}: ¡Parda (Empate)!`);
    } else {
      addLog(
        room,
        `Baza ${state.bazaIndex + 1} para ${bazaWinner === 0 ? 'Nosotros' : 'Ellos'}.`,
        bazaWinner
      );
    }

    if (handWinner !== null) {
      const pts = getTrucoAcceptPoints(state.trucoLevel, state.scores);
      const label =
        state.trucoLevel === 0 ? 'Mano ganada' : getTrucoLabel(state.trucoLevel);
      finishHand(room, handWinner, label, pts);
      return;
    }

    // Start next baza and clear round-specific directives
    state.bazaIndex = (state.bazaIndex + 1) as 0 | 1 | 2;
    state.teamDirectives = [null, null];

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

  // Wait up to 2.2s if bot just asked a query to a human
  if (
    state.activeQuery &&
    !state.activeQuery.answerText &&
    !state.seats[state.activeQuery.toSeat]?.isBot &&
    Date.now() < room.queryWaitUntil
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
  // 2. Pending Flor awaiting a team with a bot
  else if (state.pendingFlor) {
    const teamSeats = state.seats.filter(
      (s) => s.team === state.pendingFlor!.awaitingTeam && !s.folded
    );
    const bot = teamSeats.find((s) => s.isBot && s.hasFlor) || teamSeats.find((s) => s.isBot);
    // Only auto-act if there is NO human on that team, OR if the human isn't the sole responder
    const hasHuman = teamSeats.some((s) => !s.isBot);
    if (bot && !hasHuman) actingBotSeat = bot.seat;
  }
  // 3. Pending Envido awaiting a team
  else if (state.pendingEnvido) {
    const teamSeats = state.seats.filter(
      (s) => s.team === state.pendingEnvido!.awaitingTeam && !s.folded
    );
    const hasHuman = teamSeats.some((s) => !s.isBot);
    if (!hasHuman) {
      const bot =
        teamSeats.find(
          (s) => s.seat !== state.pendingEnvido!.deferredToPartnerBySeat && s.isBot
        ) || teamSeats.find((s) => s.isBot);
      if (bot) actingBotSeat = bot.seat;
    } else if (
      state.pendingEnvido.deferredToPartnerBySeat !== null &&
      state.pendingEnvido.deferredToPartnerBySeat !== undefined
    ) {
      // If human deferred to bot partner
      const partnerIdx = getPartnerSeat(
        state.pendingEnvido.deferredToPartnerBySeat,
        state.seats.length
      );
      if (partnerIdx !== null && state.seats[partnerIdx]?.isBot) {
        actingBotSeat = partnerIdx;
      }
    }
  }
  // 4. Pending Truco awaiting a team
  else if (state.pendingTruco) {
    const teamSeats = state.seats.filter(
      (s) => s.team === state.pendingTruco!.awaitingTeam && !s.folded
    );
    const hasHuman = teamSeats.some((s) => !s.isBot);
    if (!hasHuman) {
      const bot = teamSeats.find((s) => s.isBot);
      if (bot) actingBotSeat = bot.seat;
    }
  }
  // 5. Normal turn
  else if (state.seats[state.turnSeat]?.isBot) {
    actingBotSeat = state.turnSeat;
  }

  if (actingBotSeat === null) return;

  const targetSeat = actingBotSeat;
  const delay = 650 + Math.floor(Math.random() * 450);

  room.botTimer = setTimeout(() => {
    const profile = getRoomPartnerProfile(room);
    const decision = decideBotAction(room.state, targetSeat, profile, room.telemetry);
    if (!decision) return;

    const botId = room.state.seats[targetSeat].id;
    applyActionInternal(room, targetSeat, botId, decision);
  }, delay);
}

export function handleUserAction(
  roomId: string,
  user: KingsUser,
  action: PlayerAction
): { ok: boolean; error?: string } {
  const room = findRoomByCodeOrId(roomId);
  if (!room) return { ok: false, error: 'Sala no encontrada' };

  if (action.type === 'start_match') {
    if (room.state.hostUserId !== user.id) {
      return { ok: false, error: 'Solo el anfitrión puede iniciar' };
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
    if (room.state.phase !== 'LOBBY' || room.state.hostUserId !== user.id) {
      return { ok: false, error: 'No permitido' };
    }
    room.state.mode = action.mode;
    room.state.seats = createInitialSeats(action.mode, user, true);
    broadcastRoom(room);
    return { ok: true };
  }

  if (action.type === 'configure_seat') {
    if (room.state.phase !== 'LOBBY' || room.state.hostUserId !== user.id) {
      return { ok: false, error: 'No permitido' };
    }
    const target = room.state.seats[action.seat];
    if (!target || action.seat === 0) return { ok: false, error: 'Asiento inválido' };

    if (action.action === 'add_bot') {
      target.id = `bot_${action.seat}_${makeId('b')}`;
      target.name = BOT_NAMES[(action.seat - 1) % BOT_NAMES.length];
      target.isBot = true;
      target.connected = true;
    } else {
      target.id = '';
      target.name = `Asiento ${action.seat + 1} (Libre)`;
      target.isBot = false;
      target.connected = false;
    }
    broadcastRoom(room);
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
  if (!seatObj) return { ok: false, error: 'No estás sentado en esta mesa' };

  return applyActionInternal(room, seatObj.seat, user.id, action);
}

function applyActionInternal(
  room: InternalRoom,
  seatIdx: number,
  actorId: string,
  action: PlayerAction
): { ok: boolean; error?: string } {
  const { state } = room;
  const seat = state.seats[seatIdx];
  if (!seat || seat.id !== actorId) return { ok: false, error: 'Actor inválido' };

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

  // Consultas en mesa (2v2)
  if (action.type === 'ask_query') {
    if (state.mode !== '2v2') return { ok: false, error: 'Solo disponible en 2v2' };
    const partnerIdx = getPartnerSeat(seatIdx, 4);
    if (partnerIdx === null) return { ok: false, error: 'Sin compañero' };

    const questionText =
      action.queryType === 'juego'
        ? '¿Qué tienes? ¿Voy?'
        : '¿Cómo estás de Envido?';

    state.activeQuery = {
      id: makeId('q'),
      fromSeat: seatIdx,
      toSeat: partnerIdx,
      type: action.queryType,
      questionText,
      timestamp: Date.now(),
    };

    if (seat.isBot) {
      room.telemetry.botQueriedThisHand = true;
      room.queryWaitUntil = Date.now() + 2600;
    } else {
      room.telemetry.humanQueryType = action.queryType;
    }

    addBubble(room, seatIdx, questionText, 'query');
    addLog(room, `${seat.name}: "${questionText}"`, seat.team);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'answer_query') {
    if (!state.activeQuery || state.activeQuery.toSeat !== seatIdx) {
      return { ok: false, error: 'No hay consulta pendiente para ti' };
    }
    state.activeQuery.answerText = action.answer;
    if (!seat.isBot) {
      room.telemetry.humanQueryAnswer = action.answer;
    }
    addBubble(room, seatIdx, action.answer, 'reply');
    addLog(room, `${seat.name} responde: "${action.answer}"`, seat.team);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  // Tactical directive to partner in 2v2: "¡Voy!" or "Juega pasando"
  if (action.type === 'send_directive') {
    if (state.mode !== '2v2') return { ok: false, error: 'Solo disponible en 2v2' };
    if (seat.folded) return { ok: false, error: 'Te fuiste al mazo' };
    state.teamDirectives[seat.team] = action.directive;
    let label = '¡Voy! (A ganar)';
    if (action.directive === 'pasa') label = 'Juega pasando (voltea)';
    else if (action.directive === 'juega_pequeno') label = 'Juega pequeño';
    else if (action.directive === 'juega_alto') label = 'Juega alto';

    addBubble(room, seatIdx, label, 'reply');
    addLog(room, `${seat.name}: "${label}"`, seat.team);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }


  // Flor de Entrada (Baza 1 before playing first card; can also override pendingEnvido)
  if (action.type === 'sing_flor_entrada') {
    if (!seat.hasFlor || seat.playedCards.length > 0 || state.bazaIndex !== 0) {
      return { ok: false, error: 'No puedes cantar Flor de Entrada ahora' };
    }
    seat.florState = 'sung_entrada';
    if (state.pendingEnvido) {
      state.pendingEnvido = null;
      state.envidoResolved = true;
      addLog(room, `${seat.name} canta Flor y anula el Envido.`, seat.team);
    }
    const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
    state.pendingFlor = {
      calledBySeat: seatIdx,
      calledByTeam: seat.team,
      awaitingTeam: oppTeam,
      level: 1,
      currentStake: 3,
      declineStake: 3,
      isALey: false,
    };
    addBubble(room, seatIdx, '¡Flor!', 'canto');
    addLog(room, `${seat.name} canta ¡Flor!`, seat.team);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  // Hide Flor to Salir a Ley
  if (action.type === 'hide_flor_ley') {
    if (!seat.hasFlor || seat.florState !== 'available') {
      return { ok: false, error: 'No aplica' };
    }
    seat.florState = 'hidden_for_ley';
    if (!seat.isBot) {
      room.telemetry.humanWentALey = true;
    }
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  // Sing Flor (A Ley) in Baza 2 before throwing 2nd card
  if (action.type === 'sing_flor_ley') {
    if (
      !seat.hasFlor ||
      seat.florState !== 'hidden_for_ley' ||
      state.bazaIndex !== 1 ||
      state.turnSeat !== seatIdx
    ) {
      return { ok: false, error: 'Solo puedes cantar Flor A Ley en tu turno de la 2.ª baza' };
    }
    seat.florState = 'sung_ley';
    if (!seat.isBot) room.telemetry.humanWentALey = true;
    const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
    state.pendingFlor = {
      calledBySeat: seatIdx,
      calledByTeam: seat.team,
      awaitingTeam: oppTeam,
      level: 1,
      currentStake: 3,
      declineStake: 3,
      isALey: true,
    };
    addBubble(room, seatIdx, '¡Flor (A Ley)!', 'canto');
    addLog(room, `${seat.name} canta ¡Flor (A Ley)! en la segunda baza.`, seat.team);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'accept_flor') {
    if (!state.pendingFlor || state.pendingFlor.awaitingTeam !== seat.team) {
      return { ok: false, error: 'No hay Flor pendiente' };
    }
    addBubble(room, seatIdx, 'Flor aceptada', 'canto');
    resolveFlorContest(room);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'raise_flor') {
    if (!state.pendingFlor || state.pendingFlor.awaitingTeam !== seat.team) {
      return { ok: false, error: 'No hay Flor pendiente' };
    }
    if (!seat.hasFlor) {
      return { ok: false, error: 'Necesitas tener Flor para subir a Contraflor' };
    }
    if (seat.florState === 'available' || seat.florState === 'hidden_for_ley') {
      seat.florState = state.bazaIndex === 1 ? 'sung_ley' : 'sung_entrada';
    }
    const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
    const label = action.level === 3 ? '¡Contraflor al Resto!' : '¡Contraflor!';
    const newStake = action.level === 3 ? calculateFaltaPoints(state.scores) : 6;
    state.pendingFlor = {
      ...state.pendingFlor,
      calledBySeat: seatIdx,
      calledByTeam: seat.team,
      awaitingTeam: oppTeam,
      level: action.level,
      declineStake: state.pendingFlor.currentStake,
      currentStake: newStake,
    };
    addBubble(room, seatIdx, label, 'canto');
    addLog(room, `${seat.name} canta ${label}`, seat.team);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  // Envido actions
  if (action.type === 'call_envido') {
    if (state.envidoResolved || state.pendingEnvido || state.pendingFlor) {
      return { ok: false, error: 'El Envido no está disponible ahora' };
    }
    if (state.bazaIndex !== 0 || seat.playedCards.length > 0) {
      return { ok: false, error: 'El Envido solo se canta antes de jugar la primera carta' };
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

    state.pendingEnvido = {
      calledBySeat: seatIdx,
      calledByTeam: seat.team,
      awaitingTeam: oppTeam,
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
    if (seat.hasFlor && seat.florState === 'available') {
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
    addBubble(room, seatIdx, '¡Quiero!', 'canto');
    resolveEnvidoContest(room);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'decline_envido') {
    if (!state.pendingEnvido || state.pendingEnvido.awaitingTeam !== seat.team) {
      return { ok: false, error: 'No hay Envido pendiente para tu equipo' };
    }
    // If player had Flor available and declined Envido in Baza 1 -> automatically keeps Flor hidden for Salir a Ley!
    if (seat.hasFlor && seat.florState === 'available') {
      seat.florState = 'hidden_for_ley';
      if (!seat.isBot) room.telemetry.humanWentALey = true;
    }
    const { calledByTeam, declineStake } = state.pendingEnvido;
    state.envidoResolved = true;
    state.pendingEnvido = null;

    addBubble(room, seatIdx, 'No quiero', 'canto');
    const matchEnded = awardPoints(room, calledByTeam, declineStake, 'Envido rechazado');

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
    const prev = state.pendingEnvido;
    const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
    const faltaPts = calculateFaltaPoints(state.scores);
    const label = action.isFalta
      ? '¡Falta Envido!'
      : addAmt === 2
        ? '¡Quiero y Envido!'
        : `¡Quiero y ${addAmt} más!`;


    state.pendingEnvido = {
      calledBySeat: seatIdx,
      calledByTeam: seat.team,
      awaitingTeam: oppTeam,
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

    state.pendingTruco = {
      calledBySeat: seatIdx,
      calledByTeam: seat.team,
      awaitingTeam: oppTeam,
      level: nextLevel,
      acceptStake: getTrucoAcceptPoints(nextLevel, state.scores),
      declineStake: getTrucoDeclinePoints(nextLevel),
    };

    if (!seat.isBot) {
      room.telemetry.humanCalledTruco = true;
    }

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
    state.trucoLevel = pending.level;
    state.trucoOwnerTeam = seat.team; // Accepting team now owns "el quiero"
    state.pendingTruco = null;

    addBubble(room, seatIdx, '¡Quiero!', 'canto');
    addLog(
      room,
      `${seat.name} acepta el ${getTrucoLabel(pending.level)} (${pending.acceptStake} pts en juego).`,
      seat.team
    );
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'decline_truco') {
    if (!state.pendingTruco || state.pendingTruco.awaitingTeam !== seat.team) {
      return { ok: false, error: 'No hay Truco pendiente' };
    }
    const pending = state.pendingTruco;
    state.pendingTruco = null;
    addBubble(room, seatIdx, 'No quiero', 'canto');
    finishHand(
      room,
      pending.calledByTeam,
      `${getTrucoLabel(pending.level)} rechazado`,
      pending.declineStake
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
    state.pendingTruco = {
      calledBySeat: seatIdx,
      calledByTeam: seat.team,
      awaitingTeam: oppTeam,
      level: nextLevel,
      acceptStake: getTrucoAcceptPoints(nextLevel, state.scores),
      declineStake: getTrucoDeclinePoints(nextLevel),
    };

    if (!seat.isBot) {
      room.telemetry.humanCalledTruco = true;
    }

    addBubble(room, seatIdx, `¡Quiero y ${label}!`, 'canto');
    addLog(room, `${seat.name} sube a ¡${label}!`, seat.team);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  if (action.type === 'fold_mazo') {
    if (state.pendingEnvido || state.pendingFlor || state.pendingTruco) {
      return { ok: false, error: 'Responde al canto pendiente primero' };
    }
    seat.folded = true;
    addBubble(room, seatIdx, 'Me voy al mazo', 'canto');
    addLog(room, `${seat.name} se va al mazo.`, seat.team);

    const teamAlive = state.seats.some((s) => s.team === seat.team && !s.folded);
    if (!teamAlive) {
      const oppTeam = (seat.team === 0 ? 1 : 0) as TeamId;
      const pts = getTrucoAcceptPoints(state.trucoLevel, state.scores);
      finishHand(room, oppTeam, 'Rival se fue al mazo', pts);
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
    if (state.pendingEnvido || state.pendingFlor || state.pendingTruco) {
      return { ok: false, error: 'Hay un canto pendiente por responder' };
    }
    if (state.turnSeat !== seatIdx) {
      return { ok: false, error: 'No es tu turno' };
    }

    // Check mandatory Flor A Ley before playing 2nd card
    if (state.bazaIndex === 1 && seat.florState === 'hidden_for_ley') {
      return {
        ok: false,
        error: 'Debes cantar tu Flor (A Ley) obligatoriamente antes de tirar tu segunda carta',
      };
    }

    const cardIndex = seat.hand.findIndex((c) => c.id === action.cardId);
    if (cardIndex === -1) {
      return { ok: false, error: 'Carta no encontrada en tu mano' };
    }

    // If player had Flor in Baza 1 and plays their 1st card without singing it -> automatically enters Salir a Ley!
    if (
      state.bazaIndex === 0 &&
      seat.playedCards.length === 0 &&
      seat.florState === 'available'
    ) {
      seat.florState = 'hidden_for_ley';
      if (!seat.isBot) room.telemetry.humanWentALey = true;
    }

    const [playedCard] = seat.hand.splice(cardIndex, 1);
    const isFaceDown = Boolean(action.faceDown);

    if (isFaceDown && state.currentBazaCards.length === 0) {
      return { ok: false, error: 'La primera carta nunca se puede jugar volteada (pasando)' };
    }

    const entry: PlayedCard = {
      seat: seatIdx,
      team: seat.team,
      card: playedCard,
      faceDown: isFaceDown,
      bazaIndex: state.bazaIndex,
    };
    seat.playedCards.push(entry);
    state.currentBazaCards.push(entry);
    state.allBazasCards[state.bazaIndex].push(entry);

    if (isFaceDown) {
      addBubble(room, seatIdx, 'Paso (carta volteada)', 'canto');
      addLog(room, `${seat.name} juega pasando (carta volteada, vale 0).`, seat.team);
    }

    advanceTurnAfterCardPlay(room);
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    return { ok: true };
  }

  return { ok: false, error: 'Acción desconocida' };
}

/**
 * Sanitize state per user so hidden hands and face-down (pasando) cards are NEVER leaked to opponents.
 */
export function sanitizeStateForUser(
  state: TrucoGameState,
  viewerUserId: string
): TrucoGameState {
  const showAll = state.phase === 'HAND_END' || state.phase === 'MATCH_END';

  const maskedCard = (idx: number): Card => ({
    id: `hidden_${idx}`,
    suit: 'oros',
    rank: 1,
  });

  const maskPlayedEntry = (p: PlayedCard, idx: number): PlayedCard => {
    if (!p.faceDown || showAll || state.seats[p.seat]?.id === viewerUserId) {
      return p;
    }
    return {
      ...p,
      card: maskedCard(idx),
    };
  };

  const sanitizedSeats = state.seats.map((seat) => {
    const isSelf = seat.id === viewerUserId;
    if (isSelf || showAll) {
      return { ...seat };
    }

    return {
      ...seat,
      hand: seat.hand.map((_, idx) => maskedCard(idx)),
      playedCards: seat.playedCards.map((p, idx) => maskPlayedEntry(p, idx)),
      peekedPartnerCard: null,
      envidoPoints: state.envidoResolved ? seat.envidoPoints : 0,
      florPoints: state.florResolved ? seat.florPoints : 0,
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

  return {
    ...state,
    seats: sanitizedSeats,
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
      partnerProfile: getRoomPartnerProfile(room),
    });
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }
}
