export type Suit = 'oros' | 'copas' | 'espadas' | 'bastos';
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 10 | 11 | 12;

export interface Card {
  id: string;
  suit: Suit;
  rank: Rank;
}

export type GameMode = '1v1' | '2v2';
export type TeamId = 0 | 1;

export type HandPhase =
  | 'LOBBY'
  | 'DEALING_PEEK'
  | 'PLAYING'
  | 'HAND_REVIEW'
  | 'HAND_END'
  | 'MATCH_END';

export type TrucoLevel = 0 | 1 | 2 | 3 | 4;
// 0 = none (1 pt), 1 = Truco (3 pts), 2 = Retruco (6 pts), 3 = Vale Nueve (9 pts), 4 = Vale Juego (24 pts)

export type JuegoQueryAnswer =
  | '¡Auméntale!'
  | 'Tengo juego / Vente'
  | 'Tengo algo'
  | 'Tengo poco'
  | 'Voy'
  | 'Ven'
  | 'No vengas'
  | 'Juega la mayor'
  | 'Juega pasando'
  | 'Aún no pegues Truco'
  | 'Calma, aún no pegues Truco'
  | 'No vayas'
  | 'No tengo nada';

export type EnvidoQueryAnswer =
  | '¡Auméntale!'
  | 'Envite Alto'
  | 'Envido Alto'
  | 'Envite Medio'
  | 'Envido Medio'
  | 'Envite Bajo'
  | 'Envido Bajo'
  | 'Aún no envides'
  | 'No vayas'
  | 'Nada / No ligo';


export type QueryType = 'juego' | 'envido' | 'vengo' | 'vengo_fallback';

export interface TableQuery {
  id: string;
  fromSeat: number;
  toSeat: number;
  type: QueryType;
  questionText: string;
  answerText?: JuegoQueryAnswer | EnvidoQueryAnswer;
  timestamp: number;
}

export interface SpeechBubble {
  seat: number;
  playerName: string;
  text: string;
  kind: 'canto' | 'query' | 'reply' | 'system';
  timestamp: number;
  privateForTeam?: TeamId;
  publicText?: string;
}

export interface PendingEnvido {
  calledBySeat: number;
  calledByTeam: TeamId;
  awaitingTeam: TeamId;
  responderSeat?: number;
  consultedByBot?: boolean;
  currentStake: number;
  declineStake: number;
  isFalta: boolean;
  history: Array<{ seat: number; label: string; stake: number }>;
  deferredToPartnerBySeat?: number | null;
}

export interface PendingFlor {
  calledBySeat: number;
  calledByTeam: TeamId;
  awaitingTeam: TeamId;
  level: 1 | 2 | 3; // 1 = Flor (3), 2 = Contraflor (6), 3 = Contraflor al Resto
  currentStake: number;
  declineStake: number;
  isALey: boolean;
  isFalta?: boolean;
  extraEnvidoStake?: number;
}

export interface PendingTruco {
  calledBySeat: number;
  calledByTeam: TeamId;
  awaitingTeam: TeamId;
  responderSeat?: number;
  consultedByBot?: boolean;
  level: 1 | 2 | 3 | 4;
  acceptStake: number;
  declineStake: number;
}

export type PartnerDirective =
  | 'voy'
  | 'juega_pequeno'
  | 'juega_alto'
  | 'pasa'
  | 'pega_truco'
  | 'pega_truco_alto'
  | 'pega_truco_pequeno'
  | 'pega_truco_pasa'
  | 'no_truco'
  | 'no_envido'
  | 'ven'
  | 'no_vengas';

export interface PendingPrivo {
  kind: 'flor' | 'envido';
  calledBySeat: number;
  calledByTeam: TeamId;
  awaitingTeam: TeamId;
  enviteDeclared?: number;
  obligado?: boolean;
}


export interface PlayedCard {
  seat: number;
  team: TeamId;
  card: Card;
  faceDown?: boolean;
  tapada?: boolean;
  tapadaRevealed?: boolean;
  bazaIndex?: number;
}

export interface PlayerSeat {
  seat: number;
  team: TeamId;
  id: string;
  name: string;
  isBot: boolean;
  botPersonalityId?: string;
  botArchetype?: string;
  connected: boolean;
  hand: Card[];
  playedCards: PlayedCard[];
  peekedPartnerCard?: Card | null;
  hasFlor: boolean;
  hasFlorReservada?: boolean;
  florState: 'none' | 'available' | 'sung_entrada' | 'hidden_for_ley' | 'sung_ley' | 'burned' | 'settled';
  declaredALey?: boolean;
  leyEnvidoAmount?: number;
  leyEnvidoIsFalta?: boolean;
  envidoPoints: number;
  florPoints: number;
  folded: boolean;
}

export interface ModeStats {
  played: number;
  won: number;
  lost: number;
}

export interface PartnerProfile {
  userId: string;
  userEmail: string;
  display_name?: string;
  bluff_rate: number;      // 0..1
  ley_tendency: number;    // 0..1
  aggression_score: number;// 0..1
  query_trust: number;     // 0..1
  hands_observed: number;
  matches_played: number;
  matches_won: number;
  matches_lost?: number;
  stats_1v1?: ModeStats;
  stats_2v2?: ModeStats;
  last_adaptation_note: string;
  updated_at: number;
}

export interface HandEventLog {
  id: string;
  text: string;
  team?: TeamId;
  timestamp: number;
  privateForTeam?: TeamId;
  publicText?: string;
}

export interface RevealedEnviteEntry {
  kind: 'envido' | 'flor';
  seat: number;
  name: string;
  team: TeamId;
  points: number;
  cards: Card[];
  isWinner: boolean;
}

export interface HandResultSummary {
  winnerTeam: TeamId;
  reason: string;
  pointsAwarded: Array<{ team: TeamId; label: string; points: number }>;
  revealedEnvites: RevealedEnviteEntry[];
}

export interface AcceptedEnvido {
  stake: number;
  isFalta: boolean;
  calledByTeam: TeamId;
  acceptedByTeam: TeamId;
}

export interface AcceptedFlor {
  stake: number;
  isFalta: boolean;
  calledByTeam: TeamId;
  acceptedByTeam: TeamId;
  bothHaveFlor: boolean;
}

export interface TrucoGameState {
  roomId: string;
  roomCode: string;
  mode: GameMode;
  phase: HandPhase;
  hostUserId: string;
  scores: [number, number];
  dealerSeat: number;
  manoSeat: number;
  turnSeat: number;
  bazaIndex: 0 | 1 | 2;
  bazaWinners: Array<TeamId | 'parda' | 'oculta'>;
  currentBazaCards: PlayedCard[];
  allBazasCards: PlayedCard[][];
  vira: Card | null;
  deckRemaining: number;
  seats: PlayerSeat[];

  // Betting states
  envidoResolved: boolean;
  envidoDisputedByPartnerOnly: boolean[]; // indexed by seat if hiding Flor A Ley
  pendingEnvido: PendingEnvido | null;
  acceptedEnvido: AcceptedEnvido | null;

  florResolved: boolean;
  pendingFlor: PendingFlor | null;
  acceptedFlor: AcceptedFlor | null;

  trucoLevel: TrucoLevel;
  trucoOwnerTeam: TeamId | null; // team that holds "el quiero" (can raise next)
  pendingTruco: PendingTruco | null;
  pendingBaza2TapadaResolution?: boolean;
  pendingPrivo: PendingPrivo | null;

  // Queries & directives
  activeQuery: TableQuery | null;
  vengoResolvedBaza: number;
  teamDirectives: [PartnerDirective | null, PartnerDirective | null];
  partnerHoldTeams?: [boolean, boolean];
  bubbles: SpeechBubble[];
  logs: HandEventLog[];
  handSummary: HandResultSummary | null;
  handReviewUntil?: number | null;
  matchWinnerTeam: TeamId | null;
  handNumber: number;
  peekReadySeats: number[];
}

export interface RoomSummary {
  roomId: string;
  roomCode: string;
  mode: GameMode;
  phase: HandPhase;
  hostName: string;
  humanCount: number;
  botCount: number;
  maxSeats: number;
  scores: [number, number];
}

export interface KingsUser {
  id: string;
  email: string;
  name: string;
  role: string;
  isPremium: boolean;
}

export type PlayerAction =
  | { type: 'start_match' }
  | { type: 'next_hand' }
  | { type: 'rematch' }
  | { type: 'finish_peek' }
  | { type: 'configure_seat'; seat: number; action: 'add_bot' | 'clear_seat'; personalityId?: string }
  | { type: 'switch_mode'; mode: GameMode }
  | { type: 'join_team'; team: TeamId; seat?: number }
  | { type: 'kick_player'; seat: number }
  | { type: 'leave_room' }
  | { type: 'chat_message'; text: string }
  | {
      type: 'play_card';
      cardId: string;
      faceDown?: boolean;
      tapada?: boolean;
      callTruco?: boolean;
    }
  | { type: 'call_envido'; amount: number; isFalta?: boolean }
  | { type: 'accept_envido' }
  | { type: 'decline_envido' }
  | { type: 'defer_envido_to_partner' }
  | { type: 'raise_envido'; addAmount: number; isFalta?: boolean }
  | { type: 'sing_flor_entrada'; envidoAmount?: number; isFalta?: boolean }
  | { type: 'sing_flor_ley' }
  | { type: 'hide_flor_ley'; envidoAmount?: number; isFalta?: boolean }
  | { type: 'accept_flor' }
  | { type: 'decline_flor' }
  | { type: 'raise_flor'; level: 2 | 3 }
  | { type: 'raise_flor_envido'; addAmount: number; isFalta?: boolean }
  | { type: 'call_truco' }
  | { type: 'accept_truco' }
  | { type: 'decline_truco' }
  | { type: 'raise_truco' }
  | { type: 'fold_mazo' }
  | { type: 'ask_query'; queryType: QueryType }
  | { type: 'answer_query'; answer: JuegoQueryAnswer | EnvidoQueryAnswer }
  | { type: 'send_directive'; directive: PartnerDirective }
  | { type: 'hold_partner'; hold: boolean }
  | { type: 'pedir_privo_flor' }
  | { type: 'pedir_privo_envido'; enviteAmount?: number }
  | { type: 'respond_privo'; response: 'privo_truco' | 'no_flor' | 'son_buenas' };

