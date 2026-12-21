import type {
  Card,
  EnvidoQueryAnswer,
  JuegoQueryAnswer,
  Rank,
  Suit,
  TeamId,
} from './trucoTypes.ts';

export const SUITS: Suit[] = ['oros', 'copas', 'espadas', 'bastos'];
export const RANKS: Rank[] = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];

export const SUIT_LABELS: Record<Suit, string> = {
  oros: 'Oros',
  copas: 'Copas',
  espadas: 'Espadas',
  bastos: 'Bastos',
};

export const RANK_LABELS: Record<Rank, string> = {
  1: 'As',
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  10: 'Sota',
  11: 'Caballo',
  12: 'Rey',
};

export function createSpanishDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${rank}_${suit}`,
        suit,
        rank,
      });
    }
  }
  return deck;
}

export function shuffleDeck(deck: Card[]): Card[] {
  const copy = [...deck];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Perico: 11 (Caballo) of Vira suit. If Vira is 11, 12 (Rey) of Vira suit becomes Perico.
 */
export function isPerico(card: Card, vira: Card | null): boolean {
  if (!vira || card.suit !== vira.suit) return false;
  if (vira.rank === 11) {
    return card.rank === 12;
  }
  return card.rank === 11;
}

/**
 * Perica: 10 (Sota) of Vira suit. If Vira is 10, 12 (Rey) of Vira suit becomes Perica.
 */
export function isPerica(card: Card, vira: Card | null): boolean {
  if (!vira || card.suit !== vira.suit) return false;
  if (vira.rank === 10) {
    return card.rank === 12;
  }
  return card.rank === 10;
}

export function getCardSpecialTag(card: Card, vira: Card | null): string | null {
  if (isPerico(card, vira)) return 'Perico';
  if (isPerica(card, vira)) return 'Perica';
  if (card.rank === 1 && card.suit === 'espadas') return 'Espadilla';
  if (card.rank === 1 && card.suit === 'bastos') return 'Bastillo';
  if (card.rank === 7 && card.suit === 'espadas') return '7 Espadas';
  if (card.rank === 7 && card.suit === 'oros') return '7 Oros';
  return null;
}

/**
 * Exact Venezuelan Truco hierarchy (higher number = stronger card):
 * 1. Perico (100)
 * 2. Perica (95)
 * 3. Espadilla - 1 Espadas (90)
 * 4. Bastillo - 1 Bastos (85)
 * 5. 7 de Espadas (80)
 * 6. 7 de Oros (75)
 * 7. Tres - 3 (70)
 * 8. Dos - 2 (65)
 * 9. Ases falsos - 1 Copas / 1 Oros (60)
 * 10. Figuras / Negras - 12 (55), 11 (52), 10 (49)
 * 11. Sietes falsos - 7 Copas / 7 Bastos (40)
 * 12. 6 (30), 5 (20), 4 (10)
 */
export function getCardPower(card: Card, vira: Card | null): number {
  if (isPerico(card, vira)) return 100;
  if (isPerica(card, vira)) return 95;
  if (card.rank === 1 && card.suit === 'espadas') return 90;
  if (card.rank === 1 && card.suit === 'bastos') return 85;
  if (card.rank === 7 && card.suit === 'espadas') return 80;
  if (card.rank === 7 && card.suit === 'oros') return 75;
  if (card.rank === 3) return 70;
  if (card.rank === 2) return 65;
  if (card.rank === 1) return 60; // 1 copas / 1 oros
  if (card.rank === 12) return 55;
  if (card.rank === 11) return 52;
  if (card.rank === 10) return 49;
  if (card.rank === 7) return 40; // 7 copas / 7 bastos
  if (card.rank === 6) return 30;
  if (card.rank === 5) return 20;
  return 10; // 4
}

export function envidoFaceValue(card: Card): number {
  if (card.rank >= 10) return 0;
  return card.rank;
}

/**
 * Envido calculation:
 * - Perico = 30 pts, pairs with ANY other card (max 30 + 7 = 37).
 * - Perica = 29 pts, pairs with ANY other card (max 29 + 7 = 36).
 * - Two cards of same suit = 20 + face1 + face2.
 * - Otherwise highest single face value (0..7).
 */
export function calculateEnvido(cards: Card[], vira: Card | null): number {
  if (cards.length === 0) return 0;

  const pericoIdx = cards.findIndex((c) => isPerico(c, vira));
  const pericaIdx = cards.findIndex((c) => isPerica(c, vira));

  let best = 0;

  if (pericoIdx !== -1) {
    for (let i = 0; i < cards.length; i++) {
      if (i === pericoIdx) continue;
      // Note: if the other card is Perica, Perico + Perica gives 30 + 0 = 30 unless a 3rd card gives more,
      // keeping 37 (Perico + 7) as the strict maximum per official spec.
      const val = 30 + (i === pericaIdx ? 0 : envidoFaceValue(cards[i]));
      if (val > best) best = val;
    }
    return best;
  }

  if (pericaIdx !== -1) {
    for (let i = 0; i < cards.length; i++) {
      if (i === pericaIdx) continue;
      const val = 29 + envidoFaceValue(cards[i]);
      if (val > best) best = val;
    }
    return best;
  }

  // Standard pairs
  for (let i = 0; i < cards.length; i++) {
    const single = envidoFaceValue(cards[i]);
    if (single > best) best = single;
    for (let j = i + 1; j < cards.length; j++) {
      if (cards[i].suit === cards[j].suit) {
        const pairVal = 20 + envidoFaceValue(cards[i]) + envidoFaceValue(cards[j]);
        if (pairVal > best) best = pairVal;
      }
    }
  }

  return best;
}

/**
 * Returns ONLY the exact subset of cards (1 or 2 cards) that form the player's highest Envido score.
 * When multiple combinations yield the same score, prefers already-visible cards over passed/unplayed ones.
 */
export function getBestEnvidoCards(
  cards: Card[],
  vira: Card | null,
  hiddenCardIds?: Set<string>
): Card[] {
  if (cards.length === 0) return [];
  const isHidden = (c: Card) => (hiddenCardIds?.has(c.id) ? 1 : 0);

  const pericoIdx = cards.findIndex((c) => isPerico(c, vira));
  const pericaIdx = cards.findIndex((c) => isPerica(c, vira));

  if (pericoIdx !== -1) {
    let bestOtherIdx = -1;
    let bestVal = -1;
    let bestPenalty = 99;
    for (let i = 0; i < cards.length; i++) {
      if (i === pericoIdx) continue;
      const val = 30 + (i === pericaIdx ? 0 : envidoFaceValue(cards[i]));
      const penalty = isHidden(cards[i]);
      if (val > bestVal || (val === bestVal && penalty < bestPenalty)) {
        bestVal = val;
        bestPenalty = penalty;
        bestOtherIdx = i;
      }
    }
    return bestOtherIdx !== -1 ? [cards[pericoIdx], cards[bestOtherIdx]] : [cards[pericoIdx]];
  }

  if (pericaIdx !== -1) {
    let bestOtherIdx = -1;
    let bestVal = -1;
    let bestPenalty = 99;
    for (let i = 0; i < cards.length; i++) {
      if (i === pericaIdx) continue;
      const val = 29 + envidoFaceValue(cards[i]);
      const penalty = isHidden(cards[i]);
      if (val > bestVal || (val === bestVal && penalty < bestPenalty)) {
        bestVal = val;
        bestPenalty = penalty;
        bestOtherIdx = i;
      }
    }
    return bestOtherIdx !== -1 ? [cards[pericaIdx], cards[bestOtherIdx]] : [cards[pericaIdx]];
  }

  let bestPair: [Card, Card] | null = null;
  let bestPairVal = -1;
  let bestPairPenalty = 99;
  let bestSingle: Card = cards[0];
  let bestSingleVal = envidoFaceValue(cards[0]);
  let bestSinglePenalty = isHidden(cards[0]);

  for (let i = 0; i < cards.length; i++) {
    const sv = envidoFaceValue(cards[i]);
    const sp = isHidden(cards[i]);
    if (sv > bestSingleVal || (sv === bestSingleVal && sp < bestSinglePenalty)) {
      bestSingleVal = sv;
      bestSinglePenalty = sp;
      bestSingle = cards[i];
    }
    for (let j = i + 1; j < cards.length; j++) {
      if (cards[i].suit === cards[j].suit) {
        const pairVal = 20 + envidoFaceValue(cards[i]) + envidoFaceValue(cards[j]);
        const pairPenalty = isHidden(cards[i]) + isHidden(cards[j]);
        if (
          pairVal > bestPairVal ||
          (pairVal === bestPairVal && pairPenalty < bestPairPenalty)
        ) {
          bestPairVal = pairVal;
          bestPairPenalty = pairPenalty;
          bestPair = [cards[i], cards[j]];
        }
      }
    }
  }

  return bestPair ?? [bestSingle];
}

/**
 * Flor condition:
 * - 3 cards of same suit, OR
 * - Perico or Perica + 2 cards of same suit, OR
 * - Perico + Perica + any 3rd card
 */
export function hasFlor(cards: Card[], vira: Card | null): boolean {
  if (cards.length !== 3) return false;
  const hasPco = cards.some((c) => isPerico(c, vira));
  const hasPca = cards.some((c) => isPerica(c, vira));

  if (hasPco && hasPca) return true;

  if (hasPco || hasPca) {
    const others = cards.filter((c) => !isPerico(c, vira) && !isPerica(c, vira));
    if (others.length === 2 && others[0].suit === others[1].suit) {
      return true;
    }
    return false;
  }

  return cards[0].suit === cards[1].suit && cards[1].suit === cards[2].suit;
}

/**
 * Flor Reservada: Perico + Perica in the same hand.
 * Always wins Flor at hand end even if not sung, and wins any accepted Envite even if rivals have no Flor.
 */
export function hasFlorReservada(cards: Card[], vira: Card | null): boolean {
  if (cards.length !== 3) return false;
  return cards.some((c) => isPerico(c, vira)) && cards.some((c) => isPerica(c, vira));
}

export function calculateFlorPoints(cards: Card[], vira: Card | null): number {
  if (!hasFlor(cards, vira)) return 0;
  const pco = cards.find((c) => isPerico(c, vira));
  const pca = cards.find((c) => isPerica(c, vira));

  if (pco && pca) {
    const third = cards.find((c) => c.id !== pco.id && c.id !== pca.id);
    return 39 + (third ? envidoFaceValue(third) : 0);
  }
  if (pco) {
    const others = cards.filter((c) => c.id !== pco.id);
    return 30 + others.reduce((acc, c) => acc + envidoFaceValue(c), 0);
  }
  if (pca) {
    const others = cards.filter((c) => c.id !== pca.id);
    return 29 + others.reduce((acc, c) => acc + envidoFaceValue(c), 0);
  }
  return 20 + cards.reduce((acc, c) => acc + envidoFaceValue(c), 0);
}

/**
 * Falta Envido / Contraflor al Resto points:
 * Missing points for the LEADING team to reach 24 (or 12 if leading team is in Malas < 12).
 */
export function calculateFaltaPoints(scores: [number, number]): number {
  const leader = Math.max(scores[0], scores[1]);
  if (leader < 12) {
    return Math.max(1, 12 - leader);
  }
  return Math.max(1, 24 - leader);
}

/**
 * Evaluate Truco hand strength 0..100 for Bot AI & analytics
 */
export function evaluateTrucoStrength(cards: Card[], vira: Card | null): number {
  if (cards.length === 0) return 0;
  const powers = cards.map((c) => getCardPower(c, vira)).sort((a, b) => b - a);
  const top = powers[0] ?? 0;
  const mid = powers[1] ?? top;
  const low = powers[2] ?? mid;
  const weighted = top * 0.52 + mid * 0.34 + low * 0.14;
  return Math.min(100, Math.round(weighted));
}

export function getRecommendedJuegoAnswer(
  cards: Card[],
  vira: Card | null
): JuegoQueryAnswer {
  const powers = cards.map((c) => getCardPower(c, vira));
  const maxPower = Math.max(...powers, 0);
  const mediumCount = powers.filter((p) => p >= 65).length;

  // High: Perico (100), Perica (95), Espadilla (90), Bastillo (85), or multiple good cards
  if (maxPower >= 85 || mediumCount >= 2) {
    return 'Ven';
  }
  // Solid: 7 bravo (75-80), 3 (70)
  if (maxPower >= 70) {
    return 'Tengo algo';
  }
  // Modest / Poco: 2 (65), Ases falsos (60), 12 (52-58)
  if (maxPower >= 52) {
    return 'Tengo poco';
  }
  return 'No tengo nada';
}

export function getRecommendedEnvidoAnswer(
  cards: Card[],
  vira: Card | null
): EnvidoQueryAnswer {
  const pts = calculateEnvido(cards, vira);
  if (pts >= 30) return 'Envite Alto';
  if (pts >= 27) return 'Envite Medio';
  if (pts >= 20) return 'Envite Bajo';
  return 'Nada / No ligo';
}


export function getNextSeat(seat: number, totalSeats: number): number {
  return (seat + 1) % totalSeats;
}

export function getPartnerSeat(seat: number, totalSeats: number): number | null {
  if (totalSeats === 2) return null;
  return (seat + 2) % 4;
}

export function getTeamForSeat(seat: number): TeamId {
  return (seat % 2 === 0 ? 0 : 1) as TeamId;
}

/**
 * Returns the seat index of the teammate who plays LAST in turn order
 * (starting from manoSeat), skipping folded players.
 */
export function getLastTeamPlayerInOrder(
  seats: ReadonlyArray<{ team: TeamId; folded: boolean }>,
  manoSeat: number,
  team: TeamId
): number | null {
  const total = seats.length;
  if (total === 0) return null;
  let lastSeat: number | null = null;
  for (let i = 0; i < total; i++) {
    const sIdx = (manoSeat + i) % total;
    const seat = seats[sIdx];
    if (seat && seat.team === team && !seat.folded) {
      lastSeat = sIdx;
    }
  }
  return lastSeat;
}

export function formatCardName(card: Card, vira: Card | null = null): string {
  const tag = getCardSpecialTag(card, vira);
  const base = `${RANK_LABELS[card.rank]} de ${SUIT_LABELS[card.suit]}`;
  if (!tag || tag === 'Perico' || tag === 'Perica') return base;
  return `${base} (${tag})`;
}

export function getPlayedCardPower(
  played: { card: Card; faceDown?: boolean },
  vira: Card | null
): number {
  if (played.faceDown) return 0;
  return getCardPower(played.card, vira);
}

/**
 * Determine Baza winner from played cards in that baza.
 * Face-down (pasando) cards have power 0 (even a 4 beats them).
 * Returns winning TeamId, or 'parda' if highest card power is tied across both teams.
 */
export function resolveBazaWinner(
  playedCards: Array<{ seat: number; team: TeamId; card: Card; faceDown?: boolean }>,
  vira: Card | null
): TeamId | 'parda' {
  let bestTeam0 = -1;
  let bestTeam1 = -1;

  for (const p of playedCards) {
    const power = getPlayedCardPower(p, vira);
    if (p.team === 0 && power > bestTeam0) bestTeam0 = power;
    if (p.team === 1 && power > bestTeam1) bestTeam1 = power;
  }

  if (bestTeam0 === bestTeam1) return 'parda';
  return bestTeam0 > bestTeam1 ? 0 : 1;
}

/**
 * Determine overall Truco hand winner from bazaWinners so far, or null if hand continues.
 */
export function resolveTrucoHandWinner(
  bazaWinners: Array<TeamId | 'parda' | 'oculta'>,
  manoTeam: TeamId
): TeamId | null {
  if (bazaWinners.length === 0) return null;

  const b1 = bazaWinners[0];
  const b2 = bazaWinners[1];
  const b3 = bazaWinners[2];

  if (bazaWinners.length === 1) return null;

  if (bazaWinners.length === 2) {
    if (b2 === 'oculta') return null; // Never decide hand before 3rd baza when Baza 2 is tapada/oculta
    if (b1 !== 'parda' && b1 !== 'oculta' && b2 === 'parda') return b1; // Won 1st, tied 2nd -> B1 wins
    if (b1 === 'parda' && b2 !== 'parda') return b2; // Tied 1st, won 2nd -> B2 wins
    if (b1 !== 'parda' && b1 !== 'oculta' && b2 !== 'parda' && b1 === b2) return b1; // Won 1st and 2nd
    return null; // Need 3rd baza (either 1-1 split or both parda)
  }

  // 3 bazas completed
  if (b3 !== 'parda' && b3 !== 'oculta') return b3;
  // b3 is parda:
  if (b1 !== 'parda' && b1 !== 'oculta') return b1; // 1st baza winner breaks 3rd parda tie
  if (b2 !== 'parda' && b2 !== 'oculta') return b2;
  return manoTeam; // All 3 pardas -> Mano wins!
}

/**
 * Computes seat order starting from Mano (for Envido / Flor tie-breaking).
 */
export function getSeatOrderFromMano(manoSeat: number, totalSeats: number): number[] {
  const order: number[] = [];
  for (let i = 0; i < totalSeats; i++) {
    order.push((manoSeat + i) % totalSeats);
  }
  return order;
}

export function isMalas(score: number): boolean {
  return score < 12;
}

export function formatScoreMalasBuenas(score: number): {
  malas: number;
  buenas: number;
  stage: 'Malas' | 'Buenas';
} {
  if (score <= 12) {
    return { malas: score, buenas: 0, stage: 'Malas' };
  }
  return { malas: 12, buenas: score - 12, stage: 'Buenas' };
}
