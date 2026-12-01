import {
  calculateFaltaPoints,
  evaluateTrucoStrength,
  getCardPower,
  getPartnerSeat,
  getPlayedCardPower,
  getRecommendedEnvidoAnswer,
  getRecommendedJuegoAnswer,
  resolveBazaWinner,
} from '../shared/trucoEngine.ts';
import type {
  Card,
  EnvidoQueryAnswer,
  JuegoQueryAnswer,
  PartnerProfile,
  QueryType,
  TrucoGameState,
} from '../shared/trucoTypes.ts';

export interface HandTelemetry {
  humanBluffSignals: number;
  humanHonestSignals: number;
  humanAggressiveActions: number;
  humanConservativeActions: number;
  humanCalledTruco: boolean;
  humanCalledEnvido: boolean;
  humanUsedCustomEnvido: boolean;
  humanHadFlor: boolean;
  humanWentALey: boolean;
  humanQueryType?: QueryType;
  humanQueryAnswer?: JuegoQueryAnswer | EnvidoQueryAnswer;
  botQueriedThisHand: boolean;
}

export function createEmptyTelemetry(): HandTelemetry {
  return {
    humanBluffSignals: 0,
    humanHonestSignals: 0,
    humanAggressiveActions: 0,
    humanConservativeActions: 0,
    humanCalledTruco: false,
    humanCalledEnvido: false,
    humanUsedCustomEnvido: false,
    humanHadFlor: false,
    humanWentALey: false,
    botQueriedThisHand: false,
  };
}

function clamp01(n: number): number {
  return Math.max(0.05, Math.min(0.95, Number(n.toFixed(3))));
}

function blend(current: number, sample: number, alpha = 0.25): number {
  return clamp01(current * (1 - alpha) + sample * alpha);
}

/**
 * Update PartnerProfile after observing a completed hand where human & bot were partners (or human played).
 */
export function updateProfileFromHand(
  profile: PartnerProfile,
  humanCards: Card[],
  vira: Card | null,
  telemetry: HandTelemetry
): PartnerProfile {
  const trucoStrength = evaluateTrucoStrength(humanCards, vira);
  const envidoPts = humanCards.length > 0 ? getRecommendedEnvidoAnswer(humanCards, vira) : 'Nada / No ligo';
  const actualJuego = getRecommendedJuegoAnswer(humanCards, vira);

  let nextBluff = profile.bluff_rate;
  let nextLey = profile.ley_tendency;
  let nextAggression = profile.aggression_score;
  let nextTrust = profile.query_trust;

  // 1. Evaluate bluff_rate from Truco/Envido calls vs real strength
  if (telemetry.humanCalledTruco) {
    if (trucoStrength < 44) {
      nextBluff = blend(nextBluff, 0.85, 0.28);
    } else {
      nextBluff = blend(nextBluff, 0.12, 0.18);
    }
  }

  // 2. Evaluate query_trust & bluff_rate from query responses
  if (telemetry.humanQueryAnswer) {
    let matched = false;
    if (
      telemetry.humanQueryAnswer === 'Tengo juego / Vente' ||
      telemetry.humanQueryAnswer === 'Tengo algo' ||
      telemetry.humanQueryAnswer === 'No tengo nada'
    ) {
      matched = telemetry.humanQueryAnswer === actualJuego;
    } else {
      matched = telemetry.humanQueryAnswer === envidoPts;
    }

    if (matched) {
      nextTrust = blend(nextTrust, 0.95, 0.25);
      nextBluff = blend(nextBluff, 0.1, 0.12);
    } else {
      nextTrust = blend(nextTrust, 0.2, 0.3);
      nextBluff = blend(nextBluff, 0.78, 0.22);
    }
  }

  // 3. Evaluate ley_tendency
  if (telemetry.humanHadFlor) {
    nextLey = blend(nextLey, telemetry.humanWentALey ? 0.92 : 0.08, 0.32);
  }

  // 4. Evaluate aggression_score
  const aggSignal =
    (telemetry.humanUsedCustomEnvido ? 0.88 : telemetry.humanCalledEnvido ? 0.7 : 0.35) *
      0.5 +
    (telemetry.humanCalledTruco ? 0.85 : 0.3) * 0.5;
  nextAggression = blend(nextAggression, aggSignal, 0.22);

  // Build concise Spanish adaptation note explaining current bot strategy
  const notes: string[] = [];
  if (nextBluff >= 0.48) {
    notes.push(
      'Tu compañero bot detectó engaños frecuentes: te apoya en apuestas bajas pero evita subir a Retruco o Vale Nueve sin cartas reales.'
    );
  } else if (nextTrust >= 0.75) {
    notes.push(
      'Alta confianza en tus consultas en mesa: el bot toma decisiones críticas respaldando tus señales de Juego y Envido.'
    );
  }

  if (nextLey >= 0.45) {
    notes.push(
      'Registra tendencia a Salir a Ley: si dices No Quiero al Envido en primera baza, el bot no asume mano vacía.'
    );
  }

  if (nextAggression <= 0.36) {
    notes.push(
      'Estilo conservador detectado: el bot toma la iniciativa cantando Envido personalizado y Truco temprano.'
    );
  } else if (nextAggression >= 0.65) {
    notes.push(
      'Estilo agresivo detectado: el bot adopta rol de soporte guardando sus cartas altas para cubrir tus bazas.'
    );
  }

  const last_adaptation_note =
    notes[0] ||
    'Estilo equilibrado observado: el bot alterna iniciativa y cobertura según la Vira y la carta vista.';

  return {
    ...profile,
    bluff_rate: nextBluff,
    ley_tendency: nextLey,
    aggression_score: nextAggression,
    query_trust: nextTrust,
    hands_observed: profile.hands_observed + 1,
    last_adaptation_note,
    updated_at: Date.now(),
  };
}

export type BotDecision =
  | { type: 'answer_query'; answer: JuegoQueryAnswer | EnvidoQueryAnswer }
  | { type: 'ask_query'; queryType: QueryType }
  | { type: 'sing_flor_entrada' }
  | { type: 'sing_flor_ley' }
  | { type: 'hide_flor_ley' }
  | { type: 'accept_flor' }
  | { type: 'raise_flor'; level: 2 | 3 }
  | { type: 'call_envido'; amount: number; isFalta?: boolean }
  | { type: 'accept_envido' }
  | { type: 'decline_envido' }
  | { type: 'defer_envido_to_partner' }
  | { type: 'raise_envido'; addAmount: number; isFalta?: boolean }
  | { type: 'call_truco' }
  | { type: 'accept_truco' }
  | { type: 'decline_truco' }
  | { type: 'raise_truco' }
  | { type: 'play_card'; cardId: string; faceDown?: boolean };

export function decideBotAction(
  state: TrucoGameState,
  botSeat: number,
  partnerProfile: PartnerProfile,
  telemetry: HandTelemetry
): BotDecision | null {
  const bot = state.seats[botSeat];
  if (!bot || !bot.isBot || bot.folded) return null;

  const totalSeats = state.seats.length;
  const partnerSeat = getPartnerSeat(botSeat, totalSeats);
  const partner = partnerSeat !== null ? state.seats[partnerSeat] : null;
  const botTeam = bot.team;

  // 1. Answer pending query directed at this bot
  if (
    state.activeQuery &&
    state.activeQuery.toSeat === botSeat &&
    !state.activeQuery.answerText
  ) {
    const answer =
      state.activeQuery.type === 'juego'
        ? getRecommendedJuegoAnswer(bot.hand, state.vira)
        : getRecommendedEnvidoAnswer(bot.hand, state.vira);
    return { type: 'answer_query', answer };
  }

  // 2. Pending Flor response
  if (state.pendingFlor && state.pendingFlor.awaitingTeam === botTeam) {
    if (bot.florState === 'available' || bot.florState === 'hidden_for_ley') {
      if (bot.florPoints >= 34 && state.pendingFlor.level < 3) {
        return { type: 'raise_flor', level: 3 };
      }
      if (bot.florPoints >= 30 && state.pendingFlor.level < 2) {
        return { type: 'raise_flor', level: 2 };
      }
    }
    return { type: 'accept_flor' };
  }

  // 3. Pending Envido response
  if (state.pendingEnvido && state.pendingEnvido.awaitingTeam === botTeam) {
    // If bot is hiding Flor for Salir a Ley
    if (bot.florState === 'hidden_for_ley') {
      if (
        totalSeats === 4 &&
        partner &&
        !partner.folded &&
        state.pendingEnvido.deferredToPartnerBySeat !== botSeat
      ) {
        // Defer to partner in 2v2 so partner can contest Envido without exposing bot's Flor
        if (partner.isBot) {
          // If partner is also a bot, only defer if partner hasn't tried yet
          return { type: 'defer_envido_to_partner' };
        }
        return { type: 'defer_envido_to_partner' };
      }
      return { type: 'decline_envido' };
    }

    // Factor in partner's Envido query answer weighted by query_trust
    let partnerEnvidoBonus = 0;
    if (
      state.activeQuery &&
      state.activeQuery.type === 'envido' &&
      state.activeQuery.answerText &&
      partner
    ) {
      const trust = partner.isBot ? 0.95 : partnerProfile.query_trust;
      if (state.activeQuery.answerText === 'Envido Alto') partnerEnvidoBonus = 5 * trust;
      else if (state.activeQuery.answerText === 'Envido Medio') partnerEnvidoBonus = 2 * trust;
    }

    // Check if bot saw partner's first card and it is a 7 or Perico/Perica
    if (bot.peekedPartnerCard) {
      const p = bot.peekedPartnerCard;
      if (p.rank === 7) partnerEnvidoBonus += 1.5;
    }

    const effective = bot.envidoPoints + partnerEnvidoBonus;
    const stake = state.pendingEnvido.currentStake;
    const faltaPts = calculateFaltaPoints(state.scores);

    if (
      !state.pendingEnvido.isFalta &&
      effective >= 34 &&
      stake < faltaPts &&
      partnerProfile.bluff_rate < 0.65
    ) {
      return { type: 'raise_envido', addAmount: 0, isFalta: true };
    }
    if (!state.pendingEnvido.isFalta && effective >= 30 && stake < 6) {
      return { type: 'raise_envido', addAmount: 2 };
    }
    if (state.pendingEnvido.isFalta) {
      return effective >= 30 ? { type: 'accept_envido' } : { type: 'decline_envido' };
    }
    if (effective >= 27 || (effective >= 24 && stake <= 2)) {
      return { type: 'accept_envido' };
    }
    return { type: 'decline_envido' };
  }

  // 4. Pending Truco response
  if (state.pendingTruco && state.pendingTruco.awaitingTeam === botTeam) {
    const remaining = bot.hand;
    let strength = evaluateTrucoStrength(remaining, state.vira);

    // Bonus for partner's peeked card
    if (bot.peekedPartnerCard) {
      const peekPower = getCardPower(bot.peekedPartnerCard, state.vira);
      if (peekPower >= 85) strength += 14;
      else if (peekPower >= 70) strength += 7;
    }

    // Bonus from partner's Juego query weighted by query_trust
    if (
      state.activeQuery &&
      state.activeQuery.type === 'juego' &&
      state.activeQuery.answerText &&
      partner
    ) {
      const trust = partner.isBot ? 0.95 : partnerProfile.query_trust;
      if (state.activeQuery.answerText === 'Tengo juego / Vente') {
        strength += Math.round(18 * trust);
      } else if (state.activeQuery.answerText === 'Tengo algo') {
        strength += Math.round(8 * trust);
      } else {
        strength -= Math.round(8 * trust);
      }
    }

    // If partner tends to go A Ley & declined Envido, don't undervalue partner
    if (
      partner &&
      !partner.isBot &&
      partnerProfile.ley_tendency > 0.45 &&
      state.bazaIndex === 0
    ) {
      strength += 4;
    }

    const wonBaza1 = state.bazaWinners[0] === botTeam;
    const lostBaza1 =
      state.bazaWinners[0] !== undefined &&
      state.bazaWinners[0] !== botTeam &&
      state.bazaWinners[0] !== 'parda';

    // Tactical flee ("No quiero" / Huir):
    // If bot lost baza 1 and holds no major trump (Perico/Perica/Espadilla) and overall strength < 40,
    // run away immediately to surrender only the minimum decline stake instead of risking 3, 6, 9 or 24 pts.
    const hasTopTrump = bot.hand.some((c) => getCardPower(c, state.vira) >= 88);
    if (lostBaza1 && !hasTopTrump && strength < 40) {
      return { type: 'decline_truco' };
    }

    if (wonBaza1) strength += 16;
    if (state.teamDirectives[botTeam] === 'voy') strength += 15;
    if (state.teamDirectives[botTeam] === 'juega_alto') strength += 12;

    const lvl = state.pendingTruco.level;
    // Deciding on raising ("Quiero y Retruco", "Quiero y Vale Nueve", "Quiero y Vale Juego")
    // When holding monster hand (Perico, Perica, Espadilla, or winning baza 1 with high backup), revirar!
    const canRaise =
      lvl < 4 &&
      (hasTopTrump || wonBaza1) &&
      strength >= (lvl === 1 ? 70 : lvl === 2 ? 80 : 88);

    if (canRaise) {
      return { type: 'raise_truco' };
    }

    const threshold = lvl === 1 ? 38 : lvl === 2 ? 50 : 64;
    if (strength >= threshold) {
      return { type: 'accept_truco' };
    }
    return { type: 'decline_truco' };
  }


  // 5. Active Turn Actions
  if (state.turnSeat !== botSeat) return null;

  // Mandatory Flor A Ley before playing 2nd card
  if (state.bazaIndex === 1 && bot.florState === 'hidden_for_ley') {
    return { type: 'sing_flor_ley' };
  }

  // Decide on Flor in Baza 1 (Entrada vs Salir a Ley)
  if (
    state.bazaIndex === 0 &&
    bot.playedCards.length === 0 &&
    bot.florState === 'available'
  ) {
    // 45% chance to go A Ley in 2v2 so partner can contest Envido; 30% in 1v1
    const leyProb = totalSeats === 4 ? 0.48 : 0.28;
    if (Math.random() < leyProb) {
      return { type: 'hide_flor_ley' };
    }
    return { type: 'sing_flor_entrada' };
  }

  // In 2v2, initiate a Consulta when holding intermediate cards and haven't queried yet
  if (
    totalSeats === 4 &&
    partner &&
    !partner.folded &&
    bot.playedCards.length === 0 &&
    !state.activeQuery &&
    !telemetry.botQueriedThisHand
  ) {
    const botStrength = evaluateTrucoStrength(bot.hand, state.vira);
    if (!state.envidoResolved && bot.envidoPoints >= 25 && bot.envidoPoints <= 29) {
      return { type: 'ask_query', queryType: 'envido' };
    }
    if (botStrength >= 44 && botStrength <= 68) {
      return { type: 'ask_query', queryType: 'juego' };
    }
  }

  // Call Envido in Baza 1 (if not hiding Flor A Ley)
  if (
    !state.envidoResolved &&
    !state.pendingEnvido &&
    state.bazaIndex === 0 &&
    bot.playedCards.length === 0 &&
    bot.florState !== 'hidden_for_ley'
  ) {
    // If human partner is conservative, bot steps up with 26+; otherwise 28+
    const minEnvidoToCall =
      partner && !partner.isBot && partnerProfile.aggression_score < 0.38 ? 26 : 28;
    if (bot.envidoPoints >= minEnvidoToCall) {
      const customAmount =
        bot.envidoPoints >= 33 ? 5 : bot.envidoPoints >= 30 ? 3 : 2;
      return { type: 'call_envido', amount: customAmount };
    }
  }

  // Call Truco / Raise Truco
  if (
    !state.pendingTruco &&
    state.trucoLevel < 3 &&
    (state.trucoLevel === 0 || state.trucoOwnerTeam === botTeam)
  ) {
    const strength = evaluateTrucoStrength(bot.hand, state.vira);
    const wonBaza1 = state.bazaWinners[0] === botTeam;
    const bluffChance = partnerProfile.bluff_rate < 0.35 ? 0.1 : 0.03;

    // Conservative human partner -> bot leads Truco calls at slightly lower threshold
    const trucoThreshold =
      partner && !partner.isBot && partnerProfile.aggression_score < 0.38
        ? 64
        : partner && !partner.isBot && partnerProfile.aggression_score > 0.65
          ? 76 // support role: wait for real strength
          : 70;

    if (
      (state.trucoLevel === 0 && (strength >= trucoThreshold || (wonBaza1 && strength >= 56))) ||
      (state.trucoLevel > 0 && strength >= 80 && wonBaza1) ||
      (state.trucoLevel === 0 && state.bazaIndex >= 1 && Math.random() < bluffChance)
    ) {
      return { type: 'call_truco' };
    }
  }

  // Choose best card (normal or pasando / face-down)
  const choice = chooseBotCard(state, botSeat, partnerProfile);
  if (!choice) return null;
  return { type: 'play_card', cardId: choice.card.id, faceDown: choice.faceDown };
}

function chooseBotCard(
  state: TrucoGameState,
  botSeat: number,
  partnerProfile: PartnerProfile
): { card: Card; faceDown: boolean } | null {
  const bot = state.seats[botSeat];
  if (!bot || bot.hand.length === 0) return null;

  const sortedAsc = [...bot.hand].sort(
    (a, b) => getCardPower(a, state.vira) - getCardPower(b, state.vira)
  );
  const directive = state.teamDirectives[bot.team];
  const played = state.currentBazaCards;

  // Explicit directives from partner:
  if (directive === 'pasa' && played.length > 0) {
    return { card: sortedAsc[0], faceDown: true };
  }
  if (directive === 'juega_pequeno') {
    // Play lowest card
    return { card: sortedAsc[0], faceDown: false };
  }
  if (directive === 'juega_alto') {
    // Play highest card to secure
    return { card: sortedAsc[sortedAsc.length - 1], faceDown: false };
  }

  if (played.length === 0) {
    // Leading the baza
    if (directive === 'voy') {
      // Partner said "¡Voy!" -> lead strongest card to win the round
      return { card: sortedAsc[sortedAsc.length - 1], faceDown: false };
    }
    if (state.bazaIndex === 0) {
      if (partnerProfile.aggression_score >= 0.62 && sortedAsc.length >= 2) {
        return { card: sortedAsc[Math.min(1, sortedAsc.length - 1)], faceDown: false };
      }
      return {
        card: sortedAsc.length === 3 ? sortedAsc[1] : sortedAsc[sortedAsc.length - 1],
        faceDown: false,
      };
    }
    return { card: sortedAsc[sortedAsc.length - 1], faceDown: false };
  }

  // Evaluate current board state using getPlayedCardPower (faceDown = 0)
  const currentWinner = resolveBazaWinner(played, state.vira);
  let oppMaxPower = -1;
  for (const p of played) {
    if (p.team !== bot.team) {
      const pwr = getPlayedCardPower(p, state.vira);
      if (pwr > oppMaxPower) oppMaxPower = pwr;
    }
  }

  const numPlayers = state.seats.length;
  const remainingSeatsInBaza = numPlayers - played.length - 1;

  // If bot's team is currently winning and no opponent remains after bot: pass face-down to hide info!
  if (currentWinner === bot.team && remainingSeatsInBaza === 0) {
    return { card: sortedAsc[0], faceDown: true };
  }

  // If partner said "¡Voy!", bot does everything possible to secure/win this baza
  if (directive === 'voy') {
    if (currentWinner === bot.team) {
      const teamMax = Math.max(
        ...played
          .filter((p) => p.team === bot.team)
          .map((p) => getPlayedCardPower(p, state.vira)),
        0
      );
      // If partner already played a Perico/Perica/Espadilla (>= 90), no need to waste bot's top card
      if (teamMax >= 90) {
        return { card: sortedAsc[0], faceDown: true };
      }
      // Otherwise if an opponent still plays after bot and partner's card is beatable, reinforce with strongest if higher!
      const strongest = sortedAsc[sortedAsc.length - 1];
      if (remainingSeatsInBaza > 0 && getCardPower(strongest, state.vira) > teamMax) {
        return { card: strongest, faceDown: false };
      }
      return { card: sortedAsc[0], faceDown: false };
    }

    // Opponent is winning -> play strongest card that beats them (or best card to try!)
    const beatingCards = sortedAsc.filter((c) => getCardPower(c, state.vira) > oppMaxPower);
    if (beatingCards.length > 0) {
      // If opponent still plays after bot, pick strongest to lock the round; otherwise minimum winning card
      const chosen =
        remainingSeatsInBaza > 0
          ? beatingCards[beatingCards.length - 1]
          : beatingCards[0];
      return { card: chosen, faceDown: false };
    }
  }

  // Normal support check: if partner is winning strongly (>= 80)
  if (currentWinner === bot.team) {
    const teamMax = Math.max(
      ...played
        .filter((p) => p.team === bot.team)
        .map((p) => getPlayedCardPower(p, state.vira)),
      0
    );
    if (teamMax >= 80) {
      return { card: sortedAsc[0], faceDown: true };
    }
  }

  // Find lowest card that strictly beats oppMaxPower (note: 4 has power 10, so it beats face-down 0!)
  const winningCard = sortedAsc.find((c) => getCardPower(c, state.vira) > oppMaxPower);
  if (winningCard) return { card: winningCard, faceDown: false };

  // Otherwise try to tie (parda) if won baza 1
  const tieCard = sortedAsc.find((c) => getCardPower(c, state.vira) === oppMaxPower);
  if (tieCard && state.bazaWinners[0] === bot.team) {
    return { card: tieCard, faceDown: false };
  }

  // Cannot win this baza -> play weakest card passing face-down (vale 0) to conceal hand
  return { card: sortedAsc[0], faceDown: true };
}
