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
  PartnerDirective,
  PartnerProfile,
  PlayerSeat,
  QueryType,
  TeamId,
  TrucoGameState,
} from '../shared/trucoTypes.ts';
import { getBotPersonality } from './botPersonalities.ts';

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
  botQueriedEnvidoThisHand: boolean;
  botQueriedJuegoBazas: number[];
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
    botQueriedEnvidoThisHand: false,
    botQueriedJuegoBazas: [],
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
  const envidoPts =
    humanCards.length > 0 ? getRecommendedEnvidoAnswer(humanCards, vira) : 'Nada / No ligo';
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

  // 2. Evaluate query_trust & bluff_rate from query responses (skip tactical commands)
  if (
    telemetry.humanQueryAnswer &&
    telemetry.humanQueryAnswer !== '¡Auméntale!' &&
    telemetry.humanQueryAnswer !== 'No vayas' &&
    telemetry.humanQueryAnswer !== 'Ven' &&
    telemetry.humanQueryAnswer !== 'No vengas' &&
    telemetry.humanQueryAnswer !== 'Juega la mayor' &&
    telemetry.humanQueryAnswer !== 'Juega pasando'
  ) {
    let matched = false;
    if (
      telemetry.humanQueryAnswer === '¡Vente / Voy!' ||
      telemetry.humanQueryAnswer === 'Tengo juego / Vente' ||
      telemetry.humanQueryAnswer === 'Tengo algo' ||
      telemetry.humanQueryAnswer === 'Tengo poco' ||
      telemetry.humanQueryAnswer === 'No tengo nada'
    ) {
      matched =
        telemetry.humanQueryAnswer === actualJuego ||
        (telemetry.humanQueryAnswer === '¡Vente / Voy!' && actualJuego === 'Tengo juego / Vente') ||
        (telemetry.humanQueryAnswer === 'Tengo juego / Vente' && actualJuego === '¡Vente / Voy!');
    } else {
      matched =
        telemetry.humanQueryAnswer === envidoPts ||
        telemetry.humanQueryAnswer.replace('Envite', 'Envido') ===
          envidoPts.replace('Envite', 'Envido');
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
    (telemetry.humanUsedCustomEnvido ? 0.88 : telemetry.humanCalledEnvido ? 0.7 : 0.35) * 0.5 +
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
  | { type: 'sing_flor_entrada'; envidoAmount?: number; isFalta?: boolean }
  | { type: 'sing_flor_ley' }
  | { type: 'hide_flor_ley'; envidoAmount?: number; isFalta?: boolean }
  | { type: 'accept_flor' }
  | { type: 'decline_flor' }
  | { type: 'raise_flor'; level: 2 | 3 }
  | { type: 'raise_flor_envido'; addAmount: number; isFalta?: boolean }
  | { type: 'call_envido'; amount: number; isFalta?: boolean }
  | { type: 'accept_envido' }
  | { type: 'decline_envido' }
  | { type: 'defer_envido_to_partner' }
  | { type: 'raise_envido'; addAmount: number; isFalta?: boolean }
  | { type: 'call_truco' }
  | { type: 'accept_truco' }
  | { type: 'decline_truco' }
  | { type: 'raise_truco' }
  | { type: 'pedir_privo_flor' }
  | { type: 'pedir_privo_envido'; enviteAmount?: number }
  | { type: 'respond_privo'; response: 'privo_truco' | 'no_flor' | 'son_buenas' }
  | { type: 'fold_mazo' }
  | {
      type: 'play_card';
      cardId: string;
      faceDown?: boolean;
      tapada?: boolean;
      callTruco?: boolean;
      sayText?: string;
    };

interface SeenCardAnalysis {
  highestUnseenPower: number;
  seenCardBonus: number;
  oppFaceDownCount: number;
  oppPlayedMaxVisible: number;
}

/**
 * Expert card-counting analyzer: tracks every revealed face-up card on table + bot's hand + peeked partner card
 * to determine if high trumps (Perico 100, Perica 95, Espadilla 90, Bastillo 85) are already dead/held.
 */
function analyzeSeenCards(
  state: TrucoGameState,
  bot: PlayerSeat,
  botTeam: TeamId
): SeenCardAnalysis {
  const knownPowers = new Set<number>();
  let oppFaceDownCount = 0;
  let oppPlayedMaxVisible = -1;

  for (const c of bot.hand) {
    knownPowers.add(getCardPower(c, state.vira));
  }
  if (bot.peekedPartnerCard) {
    knownPowers.add(getCardPower(bot.peekedPartnerCard, state.vira));
  }
  for (const baza of state.allBazasCards) {
    for (const p of baza) {
      if (p.tapada && !p.tapadaRevealed && p.seat !== bot.seat) {
        continue;
      }
      if (p.faceDown) {
        if (p.team !== botTeam) oppFaceDownCount += 1;
      } else {
        const pwr = getPlayedCardPower(p, state.vira);
        knownPowers.add(pwr);
        if (p.team !== botTeam && pwr > oppPlayedMaxVisible) {
          oppPlayedMaxVisible = pwr;
        }
      }
    }
  }

  // What is the strongest trump card an opponent could realistically still hold?
  const topTrumps = [100, 95, 90, 85, 80, 75];
  let highestUnseenPower = 70;
  for (const p of topTrumps) {
    if (!knownPowers.has(p)) {
      highestUnseenPower = p;
      break;
    }
  }

  // If bot holds the highest remaining trump in deck (e.g. Perico+Perica are dead and bot has Espadilla 90),
  // boost its Truco strength!
  const myMax =
    bot.hand.length > 0 ? Math.max(...bot.hand.map((c) => getCardPower(c, state.vira))) : 0;
  let seenCardBonus = 0;
  if (myMax >= highestUnseenPower && myMax >= 75) {
    seenCardBonus += 12;
  } else if (myMax >= 80 && !knownPowers.has(100)) {
    // Still watch out for Perico
  } else if (myMax >= 80 && knownPowers.has(100) && knownPowers.has(95)) {
    seenCardBonus += 8;
  }
  if (oppFaceDownCount > 0) {
    seenCardBonus += Math.min(8, oppFaceDownCount * 4);
  }

  return {
    highestUnseenPower,
    seenCardBonus,
    oppFaceDownCount,
    oppPlayedMaxVisible,
  };
}

export function decideBotAction(
  state: TrucoGameState,
  botSeat: number,
  partnerProfile: PartnerProfile,
  telemetry: HandTelemetry
): BotDecision | null {
  const bot = state.seats[botSeat];
  if (!bot || !bot.isBot || bot.folded) return null;

  const persona = getBotPersonality(bot.botPersonalityId);
  const totalSeats = state.seats.length;
  const partnerSeat = getPartnerSeat(botSeat, totalSeats);
  const partner = partnerSeat !== null ? state.seats[partnerSeat] : null;
  const botTeam = bot.team;
  const seen = analyzeSeenCards(state, bot, botTeam);

  const teamQuery =
    state.activeQuery && state.seats[state.activeQuery.fromSeat]?.team === botTeam
      ? state.activeQuery
      : null;

  // 1. Answer pending query directed at this bot (publicly on table)
  if (
    state.activeQuery &&
    state.activeQuery.toSeat === botSeat &&
    !state.activeQuery.answerText
  ) {
    if (state.activeQuery.type === 'vengo') {
      const canCover = bot.hand.some((c) => getCardPower(c, state.vira) >= 65);
      return { type: 'answer_query', answer: canCover ? 'Voy' : 'Ven' };
    }

    if (state.activeQuery.type === 'juego') {
      // Exact rule: If partner asks "¿Voy?" when facing a rival card on board, say ¡Vente / Voy! ONLY if I can beat it
      if (!state.pendingTruco) {
        let oppMaxPower = -1;
        let teamMaxPower = -1;
        for (const p of state.currentBazaCards) {
          const pwr = getPlayedCardPower(p, state.vira);
          if (p.team === botTeam) {
            if (pwr > teamMaxPower) teamMaxPower = pwr;
          } else {
            if (pwr > oppMaxPower) oppMaxPower = pwr;
          }
        }
        const botAlreadyPlayedBaza = state.currentBazaCards.some((c) => c.seat === botSeat);
        if (oppMaxPower >= 0 && oppMaxPower > teamMaxPower) {
          const canBeatRival =
            !botAlreadyPlayedBaza && bot.hand.some((c) => getCardPower(c, state.vira) > oppMaxPower);
          return { type: 'answer_query', answer: canBeatRival ? '¡Vente / Voy!' : 'No vengas' };
        }
      }

      const realAns = getRecommendedJuegoAnswer(bot.hand, state.vira);
      const maxPower =
        bot.hand.length > 0 ? Math.max(...bot.hand.map((c) => getCardPower(c, state.vira))) : 0;

      // Personality-driven public deception / sandbagging:
      let answer: JuegoQueryAnswer = realAns;
      if (partner && partner.isBot) {
        if (maxPower < 55 && Math.random() < persona.queryBluffRate) {
          answer = 'Tengo algo';
        } else if (maxPower >= 90 && Math.random() < persona.slowPlayRate * 0.65) {
          answer = state.pendingTruco ? 'Tengo algo' : 'Tengo poco';
        }
      } else if (state.pendingTruco && maxPower >= 90 && Math.random() < persona.slowPlayRate * 0.55) {
        // Disguise Perico/Perica to human partner during rival Truco so rivals don't smell a trap and fold
        answer = 'Tengo algo';
      }
      return { type: 'answer_query', answer };
    }

    let envAns = getRecommendedEnvidoAnswer(bot.hand, state.vira);
    if (partner && partner.isBot) {
      if (bot.envidoPoints < 22 && Math.random() < persona.envidoBluffRate * 0.55) {
        envAns = 'Envite Alto';
      } else if (bot.envidoPoints >= 31 && Math.random() < persona.slowPlayRate * 0.35) {
        envAns = 'Envite Medio';
      }
    }
    return { type: 'answer_query', answer: envAns };
  }

  // 1.5 Pending Privo response
  if (state.pendingPrivo && state.pendingPrivo.awaitingTeam === botTeam) {
    const privo = state.pendingPrivo;
    if (privo.kind === 'flor') {
      const teamHasFlor = state.seats.some((s) => s.team === botTeam && !s.folded && s.hasFlor);
      if (teamHasFlor) {
        return { type: 'respond_privo', response: 'privo_truco' };
      }
      return { type: 'respond_privo', response: 'no_flor' };
    }

    if (privo.kind === 'envido') {
      const teamSeats = state.seats.filter((s) => s.team === botTeam && !s.folded);
      const teamHasFlor = teamSeats.some((s) => s.hasFlor);
      const teamMaxEnvido = Math.max(...teamSeats.map((s) => s.envidoPoints));
      const declared = privo.enviteDeclared ?? 0;

      if (teamHasFlor || teamMaxEnvido > declared) {
        return { type: 'respond_privo', response: 'privo_truco' };
      }
      if (teamMaxEnvido === declared && Math.random() < persona.envidoBluffRate * 0.3) {
        return { type: 'respond_privo', response: 'privo_truco' };
      }
      return { type: 'respond_privo', response: 'son_buenas' };
    }
  }

  // 2. Pending Flor response (only ever created when rival ALSO has Flor)
  if (state.pendingFlor && state.pendingFlor.awaitingTeam === botTeam) {
    const oppTeam = botTeam === 0 ? 1 : 0;
    const declineLosesMatch = state.scores[oppTeam] + state.pendingFlor.declineStake >= 24;

    if (bot.hasFlor) {
      if (state.pendingFlor.isFalta || state.pendingFlor.level === 3) {
        return bot.florPoints >= 31 - Math.round(persona.courageOnDefense * 3) || declineLosesMatch
          ? { type: 'accept_flor' }
          : { type: 'decline_flor' };
      }
      if (bot.florPoints >= 35 && state.pendingFlor.level < 3) {
        return { type: 'raise_flor', level: 3 };
      }
      if (bot.florPoints >= 31 && state.pendingFlor.currentStake < 6) {
        return Math.random() < 0.55
          ? { type: 'raise_flor', level: 2 }
          : { type: 'raise_flor_envido', addAmount: 3 };
      }
      if (bot.florPoints >= 28 && state.pendingFlor.currentStake === 3) {
        return { type: 'raise_flor_envido', addAmount: 2 };
      }
      if (
        state.pendingFlor.currentStake >= 6 &&
        bot.florPoints < 26 &&
        !declineLosesMatch &&
        Math.random() > persona.courageOnDefense
      ) {
        return { type: 'decline_flor' };
      }
      return { type: 'accept_flor' };
    }
    return { type: 'accept_flor' };
  }

  // 3. Pending Envido response (responder to the right consults partner in 2v2!)
  if (state.pendingEnvido && state.pendingEnvido.awaitingTeam === botTeam) {
    const isPie = botSeat === state.dealerSeat;
    if (bot.hasFlor && bot.florState === 'available' && bot.playedCards.length === 0) {
      if (
        !isPie &&
        totalSeats === 4 &&
        partner &&
        !partner.folded &&
        Math.random() < persona.leyTendency * 0.7
      ) {
        return { type: 'defer_envido_to_partner' };
      }
      return { type: 'sing_flor_entrada' };
    }
    if (bot.florState === 'hidden_for_ley') {
      if (
        totalSeats === 4 &&
        partner &&
        !partner.folded &&
        state.pendingEnvido.deferredToPartnerBySeat !== botSeat
      ) {
        return { type: 'defer_envido_to_partner' };
      }
      return { type: 'decline_envido' };
    }

    if (
      totalSeats === 4 &&
      partner &&
      !partner.folded &&
      !state.pendingEnvido.consultedByBot &&
      state.pendingEnvido.deferredToPartnerBySeat !== partnerSeat
    ) {
      return { type: 'ask_query', queryType: 'envido' };
    }

    const oppTeam = botTeam === 0 ? 1 : 0;
    const oppScore = state.scores[oppTeam];
    const botScore = state.scores[botTeam];
    const stake = state.pendingEnvido.currentStake;
    const declineStake = state.pendingEnvido.declineStake;
    const faltaPts = calculateFaltaPoints(state.scores);
    const declineLosesMatch = oppScore + declineStake >= 24;

    let partnerEnvidoBonus = 0;
    if (teamQuery && teamQuery.type === 'envido' && teamQuery.answerText && partner) {
      const ans = teamQuery.answerText;
      if (state.pendingEnvido.consultedByBot && ans === '¡Auméntale!') {
        if (!state.pendingEnvido.isFalta) {
          return { type: 'raise_envido', addAmount: stake === 2 ? 3 : 2 };
        }
        return { type: 'accept_envido' };
      }
      if (state.pendingEnvido.consultedByBot && ans === 'No vayas') {
        return { type: 'decline_envido' };
      }
      const trust = partner.isBot ? 0.92 : partnerProfile.query_trust;
      if (ans === 'Envite Alto' || ans === 'Envido Alto') partnerEnvidoBonus = 5 * trust;
      else if (ans === 'Envite Medio' || ans === 'Envido Medio') partnerEnvidoBonus = 2.5 * trust;
      else if (ans === 'Envite Bajo' || ans === 'Envido Bajo') partnerEnvidoBonus = 1 * trust;
    }

    if (bot.peekedPartnerCard && bot.peekedPartnerCard.rank === 7) {
      partnerEnvidoBonus += 1.5;
    }

    const effective = bot.envidoPoints + partnerEnvidoBonus;

    if (
      !state.pendingEnvido.isFalta &&
      (effective >= 33 || (effective >= 31 && botScore >= 18)) &&
      stake < faltaPts &&
      partnerProfile.bluff_rate < 0.65
    ) {
      return { type: 'raise_envido', addAmount: 0, isFalta: true };
    }
    if (!state.pendingEnvido.isFalta && effective >= 31 && stake < 6) {
      return { type: 'raise_envido', addAmount: stake === 2 ? 3 : 2 };
    }
    if (!state.pendingEnvido.isFalta && effective >= 29 && stake <= 4) {
      return { type: 'raise_envido', addAmount: 2 };
    }

    // Personality-driven counter-bluff Envido raise (+2) with weak Envido to test rivals
    if (
      !state.pendingEnvido.isFalta &&
      stake <= 2 &&
      effective < 25 &&
      (totalSeats === 2 || Boolean(teamQuery?.answerText)) &&
      Math.random() < persona.envidoBluffRate * (partner && !partner.isBot ? 0.4 : 0.75)
    ) {
      return { type: 'raise_envido', addAmount: 2 };
    }

    if (state.pendingEnvido.isFalta) {
      return effective >= 30 || declineLosesMatch
        ? { type: 'accept_envido' }
        : { type: 'decline_envido' };
    }
    if (
      declineLosesMatch ||
      effective >= 27 ||
      (effective >= 24 && stake <= 2) ||
      (effective >= 22 && stake <= 2 && Math.random() < persona.courageOnDefense * 0.5)
    ) {
      return { type: 'accept_envido' };
    }
    return { type: 'decline_envido' };
  }

  // 4. Pending Truco response (responder MUST consult partner first in 2v2!)
  if (state.pendingTruco && state.pendingTruco.awaitingTeam === botTeam) {
    const activeDirective = state.teamDirectives[botTeam];
    const isTrucoDirective =
      activeDirective === 'pega_truco' ||
      activeDirective === 'pega_truco_alto' ||
      activeDirective === 'pega_truco_pequeno' ||
      activeDirective === 'pega_truco_pasa';
    if (isTrucoDirective) {
      return state.pendingTruco.level < 4 ? { type: 'raise_truco' } : { type: 'accept_truco' };
    }
    if (
      totalSeats === 4 &&
      partner &&
      !partner.folded &&
      !state.pendingTruco.consultedByBot
    ) {
      return { type: 'ask_query', queryType: 'juego' };
    }

    const remaining = bot.hand;
    const oppTeam = botTeam === 0 ? 1 : 0;
    const lvl = state.pendingTruco.level;
    let strength = evaluateTrucoStrength(remaining, state.vira) + seen.seenCardBonus;
    const maxBotPower =
      remaining.length > 0
        ? Math.max(...remaining.map((c) => getCardPower(c, state.vira)))
        : 0;
    // Card power > 65 means strictly greater than 2 (3 = 70, 7 Oros = 75, 7 Espadas = 80, Bastillo = 85, Espadilla = 90, Perica = 95, Perico = 100)
    const hasCardOverTwo = maxBotPower > 65;

    if (bot.peekedPartnerCard) {
      const peekPower = getCardPower(bot.peekedPartnerCard, state.vira);
      if (peekPower >= 85) strength += 14;
      else if (peekPower >= 70) strength += 7;
    }

    const ans =
      teamQuery && teamQuery.type === 'juego' && teamQuery.answerText && partner
        ? teamQuery.answerText
        : undefined;
    const partnerSaysEmpty = ans === 'No tengo nada' || ans === 'No vengas';
    const partnerSaysWeak = partnerSaysEmpty || ans === 'Tengo poco';
    const partnerSaysStrong =
      ans === '¡Vente / Voy!' ||
      ans === 'Tengo juego / Vente' ||
      ans === '¡Auméntale!' ||
      ans === 'Tengo algo';

    if (ans && partner) {
      if (state.pendingTruco.consultedByBot && ans === '¡Auméntale!') {
        return lvl < 4 ? { type: 'raise_truco' } : { type: 'accept_truco' };
      }
      if (state.pendingTruco.consultedByBot && ans === 'No vayas') {
        return { type: 'decline_truco' };
      }
      const trust = partner.isBot ? 0.92 : partnerProfile.query_trust;
      if (ans === '¡Vente / Voy!' || ans === 'Tengo juego / Vente') {
        strength += Math.round(18 * trust);
      } else if (ans === 'Tengo algo') {
        strength += Math.round(10 * trust);
      } else if (ans === 'Tengo poco') {
        strength +=
          !partner.isBot && partnerProfile.bluff_rate >= 0.45 ? 4 : -4;
      } else {
        strength -=
          !partner.isBot && partnerProfile.bluff_rate >= 0.55 ? 4 : Math.round(12 * trust);
      }
    }

    if (
      partner &&
      !partner.isBot &&
      partnerProfile.ley_tendency > 0.45 &&
      state.bazaIndex === 0
    ) {
      strength += 4;
    }

    const wonBaza1 = state.bazaWinners[0] === botTeam;
    const baza1Parda = state.bazaWinners[0] === 'parda';
    const lostBaza1 =
      state.bazaWinners[0] !== undefined &&
      state.bazaWinners[0] !== botTeam &&
      state.bazaWinners[0] !== 'parda';

    const hasUnrevealedOppTapada = state.currentBazaCards.some(
      (p) => p.team !== botTeam && Boolean(p.tapada) && !p.tapadaRevealed
    );
    let oppCurrentMax = -1;
    let teamCurrentMax = -1;
    for (const p of state.currentBazaCards) {
      if (p.tapada && !p.tapadaRevealed && p.seat !== botSeat) continue;
      const pwr = getPlayedCardPower(p, state.vira);
      if (p.team === botTeam) {
        if (pwr > teamCurrentMax) teamCurrentMax = pwr;
      } else {
        if (pwr > oppCurrentMax) oppCurrentMax = pwr;
      }
    }
    if (hasUnrevealedOppTapada) {
      if (teamCurrentMax >= 75 && wonBaza1) strength += 10;
      else if (teamCurrentMax < 60 && !wonBaza1 && maxBotPower < 75) strength -= 8;
    }
    const oppUnplayed = state.seats.some(
      (s) =>
        s.team !== botTeam &&
        !s.folded &&
        !state.currentBazaCards.some((c) => c.seat === s.seat)
    );
    const partnerUnplayed = Boolean(
      partner &&
        !partner.folded &&
        !state.currentBazaCards.some((c) => c.seat === partner.seat)
    );
    const oppDeclineWinsMatch = state.scores[oppTeam] + state.pendingTruco.declineStake >= 24;
    const hasTopTrump = remaining.some((c) => getCardPower(c, state.vira) >= 88);

    const partnerIsHuman = Boolean(partner && !partner.isBot);
    const declineTrucoOrDeferToHuman = (): BotDecision | null => {
      if (partnerIsHuman) {
        if (ans === 'No vayas' || ans === 'No tengo nada') {
          return { type: 'decline_truco' };
        }
        if (!teamQuery || !teamQuery.answerText) {
          return { type: 'ask_query', queryType: 'juego' };
        }
        return null; // Defer to human partner so they can choose Quiero, Retruco, or No quiero
      }
      return { type: 'decline_truco' };
    };

    // Deterministic board-state check on decisive tricks
    const botAlreadyPlayedBaza = state.currentBazaCards.some((c) => c.seat === botSeat);
    const effectiveBotMax = botAlreadyPlayedBaza ? -1 : maxBotPower;

    if (
      !oppDeclineWinsMatch &&
      !hasUnrevealedOppTapada &&
      (lostBaza1 || baza1Parda || state.bazaIndex === 2)
    ) {
      if (
        oppCurrentMax >= 0 &&
        !partnerUnplayed &&
        teamCurrentMax <= oppCurrentMax &&
        (effectiveBotMax < oppCurrentMax || (effectiveBotMax === oppCurrentMax && !wonBaza1))
      ) {
        return declineTrucoOrDeferToHuman();
      }
    }

    // Guaranteed win on decisive trick when all opponents have played
    const guaranteedWin =
      !hasUnrevealedOppTapada &&
      (wonBaza1 || baza1Parda || state.bazaIndex === 2) &&
      !oppUnplayed &&
      oppCurrentMax >= 0 &&
      (teamCurrentMax > oppCurrentMax ||
        effectiveBotMax > oppCurrentMax ||
        (wonBaza1 && (teamCurrentMax === oppCurrentMax || effectiveBotMax === oppCurrentMax)));

    if (guaranteedWin) {
      return lvl < 4 ? { type: 'raise_truco' } : { type: 'accept_truco' };
    }

    // Core rule: if consulted partner says they have nothing ("No tengo nada") AND bot has no card > 2,
    // decline Truco unless bot intentionally springs a trap bluff pretending to hold high cards!
    const partnerConsulted = Boolean(ans || state.teamDirectives[botTeam]);
    const canTrapBluff =
      !lostBaza1 &&
      oppCurrentMax < 75 &&
      seen.highestUnseenPower >= 85 &&
      lvl <= 2 &&
      Math.random() < persona.trucoBluffRate * 0.42;

    if (!oppDeclineWinsMatch && partnerSaysEmpty && !hasCardOverTwo) {
      if (canTrapBluff) {
        return lvl === 1 && Math.random() < 0.65
          ? { type: 'raise_truco' }
          : { type: 'accept_truco' };
      }
      return declineTrucoOrDeferToHuman();
    }

    // Read opponent weakness: if opponent already passed/folded low and calls late Truco, courage can spot the bluff
    if (lostBaza1 && !hasTopTrump && !partnerSaysStrong && strength < 44 && !oppDeclineWinsMatch) {
      return declineTrucoOrDeferToHuman();
    }

    if (wonBaza1) strength += 16;
    if (baza1Parda) {
      if (maxBotPower >= 82) strength += 14;
      else if (maxBotPower < 58 && !partnerUnplayed) strength -= 14;
    }
    if (state.teamDirectives[botTeam] === 'voy') strength += 15;
    if (state.teamDirectives[botTeam] === 'juega_alto') strength += 12;

    // Personality reverse-bluff raise ("meter Retruco") only when top trump representation is plausible
    const coordinatedBluffRaise =
      lvl === 1 &&
      partnerConsulted &&
      !lostBaza1 &&
      oppCurrentMax < 80 &&
      seen.highestUnseenPower >= 85 &&
      Math.random() < persona.trucoBluffRate * 0.5;

    const raiseTarget = (lvl === 1 ? 70 : lvl === 2 ? 80 : 88) + persona.aggressionBias;
    const canRaise =
      lvl < 4 &&
      (hasTopTrump || wonBaza1 || (baza1Parda && maxBotPower >= 85)) &&
      strength >= raiseTarget;

    if (canRaise || coordinatedBluffRaise) {
      return { type: 'raise_truco' };
    }

    // Prefer holding a card > 2 to accept Truco (unless partner confirmed strength or wonBaza1 + solid Ace)
    const missingHighCardPenalty =
      !hasCardOverTwo && !partnerSaysStrong && !(wonBaza1 && maxBotPower >= 60) ? 14 : 0;
    const weakPartnerPenalty = partnerSaysWeak && !hasCardOverTwo ? 10 : 0;
    const baseThreshold = lvl === 1 ? 42 : lvl === 2 ? 54 : lvl === 3 ? 66 : 76;
    const threshold =
      baseThreshold +
      Math.round(persona.aggressionBias * 0.5) +
      missingHighCardPenalty +
      weakPartnerPenalty;

    const bluffCallOut =
      hasCardOverTwo &&
      lvl <= 2 &&
      !lostBaza1 &&
      oppCurrentMax < 65 &&
      Math.random() < persona.courageOnDefense * 0.45;

    if (oppDeclineWinsMatch || strength >= threshold || bluffCallOut || canTrapBluff) {
      return { type: 'accept_truco' };
    }
    return declineTrucoOrDeferToHuman();
  }

  // 5. Active Turn Actions
  if (state.turnSeat !== botSeat) return null;

  // Mandatory Flor A Ley before playing 2nd card (even if partner already sang Flor in Baza 1)
  if (state.bazaIndex === 1 && bot.florState === 'hidden_for_ley') {
    return { type: 'sing_flor_ley' };
  }

  const isPie = botSeat === state.dealerSeat;
  const oppDeclaredALey = state.seats.some(
    (s) => s.team !== botTeam && !s.folded && s.declaredALey
  );
  const florAlreadySung =
    state.florResolved ||
    Boolean(state.pendingFlor) ||
    Boolean(state.acceptedFlor) ||
    state.seats.some((s) => s.florState === 'sung_entrada' || s.florState === 'sung_ley');

  // 1. Privo de Flor (cuando el equipo lleva 21 o más puntos y tiene Flor):
  if (
    state.scores[botTeam] >= 21 &&
    state.bazaIndex === 0 &&
    bot.playedCards.length === 0 &&
    (bot.hasFlor || (partner && partner.hasFlor)) &&
    !state.florResolved &&
    !state.pendingFlor &&
    !state.pendingPrivo
  ) {
    return { type: 'pedir_privo_flor' };
  }

  // 2. Privo de Envite (cuando el equipo tiene 23 puntos, o 22 vs 23 cantando por obligado):
  const myPrivoScore = state.scores[botTeam];
  const oppPrivoScore = state.scores[botTeam === 0 ? 1 : 0];
  const isObligadoMatch =
    (myPrivoScore === 23 && oppPrivoScore === 22) || (myPrivoScore === 22 && oppPrivoScore === 23);
  if (
    (myPrivoScore === 23 || isObligadoMatch) &&
    state.bazaIndex === 0 &&
    bot.playedCards.length === 0 &&
    !state.envidoResolved &&
    !state.pendingEnvido &&
    !state.pendingFlor &&
    !state.pendingPrivo &&
    !bot.hasFlor &&
    !(partner && partner.hasFlor)
  ) {
    const teamSeats = state.seats.filter((s) => s.team === botTeam && !s.folded);
    const teamMaxEnv = Math.max(...teamSeats.map((s) => s.envidoPoints));
    return { type: 'pedir_privo_envido', enviteAmount: teamMaxEnv };
  }

  // Decide on Flor in Baza 1 (El Pie NEVER goes A Ley; must sing Flor!)
  if (state.bazaIndex === 0 && bot.playedCards.length === 0 && bot.florState === 'available') {
    if (isPie) {
      if ((oppDeclaredALey && bot.florPoints >= 28) || (bot.florPoints >= 32 && Math.random() < 0.55)) {
        return { type: 'sing_flor_entrada', envidoAmount: bot.florPoints >= 34 ? 4 : 2 };
      }
      return { type: 'sing_flor_entrada' };
    }
    if (oppDeclaredALey) {
      const roll = Math.random();
      if (bot.florPoints >= 30 && roll < 0.4) {
        return { type: 'sing_flor_entrada', envidoAmount: bot.florPoints >= 34 ? 3 : 2 };
      }
      if (roll < 0.65) {
        return bot.florPoints >= 29
          ? { type: 'hide_flor_ley', envidoAmount: 2 }
          : { type: 'hide_flor_ley' };
      }
      return { type: 'sing_flor_entrada' };
    }
    const leyProb = totalSeats === 4 ? persona.leyTendency : persona.leyTendency * 0.6;
    if (Math.random() < leyProb) {
      return { type: 'hide_flor_ley' };
    }
    if (bot.florPoints >= 33 && Math.random() < 0.35) {
      return { type: 'sing_flor_entrada', envidoAmount: 2 };
    }
    return { type: 'sing_flor_entrada' };
  }

  // Personality fakeout: declare A Ley without Flor to freeze rival Envido (El Pie NEVER goes A Ley)
  if (
    !isPie &&
    state.bazaIndex === 0 &&
    bot.playedCards.length === 0 &&
    !bot.hasFlor &&
    !bot.declaredALey &&
    !state.pendingEnvido &&
    !state.pendingFlor &&
    !state.pendingTruco &&
    bot.envidoPoints < 22 &&
    Math.random() < persona.leyTendency * 0.16
  ) {
    return { type: 'hide_flor_ley' };
  }

  const activeDirective = state.teamDirectives[botTeam];
  const wantsTrucoDirective =
    activeDirective === 'pega_truco' ||
    activeDirective === 'pega_truco_alto' ||
    activeDirective === 'pega_truco_pequeno' ||
    activeDirective === 'pega_truco_pasa';

  if (
    wantsTrucoDirective &&
    !state.pendingTruco &&
    state.trucoLevel < 4 &&
    (state.trucoLevel === 0 || state.trucoOwnerTeam === botTeam)
  ) {
    return { type: 'call_truco' };
  }

  const partnerPlayedThisBaza = Boolean(
    partner && state.currentBazaCards.some((c) => c.seat === partner.seat)
  );
  // In 2v2 Baza 1, ONLY the teammate acting last among the pair initiates Envido (unless human partner answered high)
  const canInitiateEnvidoByOrder =
    totalSeats === 2 || !partner || partner.folded || partnerPlayedThisBaza;

  // Evaluate whether bot wants to call Envido right now (or asks human partner in Baza 1)
  const canCheckEnvidoBaza1 =
    !florAlreadySung &&
    !state.envidoResolved &&
    !state.pendingEnvido &&
    state.bazaIndex === 0 &&
    bot.playedCards.length === 0 &&
    bot.florState !== 'hidden_for_ley';

  // Compute Truco desire early so bot knows if it should consult Envido & Juego BEFORE calling Truco in Baza 1!
  let trucoStrength = evaluateTrucoStrength(bot.hand, state.vira) + seen.seenCardBonus;
  if (teamQuery?.type === 'juego' && teamQuery.answerText) {
    if (
      teamQuery.answerText === '¡Auméntale!' ||
      teamQuery.answerText === '¡Vente / Voy!' ||
      teamQuery.answerText === 'Tengo juego / Vente'
    ) {
      trucoStrength += 14;
    } else if (teamQuery.answerText === 'Tengo algo') {
      trucoStrength += 7;
    } else if (teamQuery.answerText === 'Tengo poco') {
      trucoStrength += partner && !partner.isBot && partnerProfile.bluff_rate >= 0.45 ? 4 : -2;
    } else if (teamQuery.answerText === 'No vayas' || teamQuery.answerText === 'No tengo nada') {
      trucoStrength -= 24;
    }
  }

  const maxBotPower =
    bot.hand.length > 0 ? Math.max(...bot.hand.map((c) => getCardPower(c, state.vira))) : 0;
  const wonBaza1 = state.bazaWinners[0] === botTeam;
  const baza1Parda = state.bazaWinners[0] === 'parda';
  const lostBaza1 =
    state.bazaWinners[0] !== undefined &&
    state.bazaWinners[0] !== botTeam &&
    state.bazaWinners[0] !== 'parda';

  let oppCurrentMax = -1;
  let teamCurrentMax = -1;
  for (const p of state.currentBazaCards) {
    if (p.tapada && !p.tapadaRevealed && p.seat !== botSeat) continue;
    const pwr = getPlayedCardPower(p, state.vira);
    if (p.team === botTeam) {
      if (pwr > teamCurrentMax) teamCurrentMax = pwr;
    } else {
      if (pwr > oppCurrentMax) oppCurrentMax = pwr;
    }
  }
  const oppUnplayed = state.seats.some(
    (s) =>
      s.team !== botTeam &&
      !s.folded &&
      !state.currentBazaCards.some((c) => c.seat === s.seat)
  );
  const guaranteedBazaWin =
    (wonBaza1 || baza1Parda || state.bazaIndex === 2) &&
    !oppUnplayed &&
    oppCurrentMax >= 0 &&
    (teamCurrentMax > oppCurrentMax ||
      maxBotPower > oppCurrentMax ||
      (wonBaza1 && (teamCurrentMax === oppCurrentMax || maxBotPower === oppCurrentMax)));

  const holdingMonsterToBait =
    state.trucoLevel === 0 &&
    state.bazaIndex === 0 &&
    trucoStrength >= 82 &&
    !guaranteedBazaWin &&
    Math.random() < persona.slowPlayRate;

  const teamConsultedJuego =
    totalSeats === 2 ||
    Boolean(teamQuery?.type === 'juego' && teamQuery.answerText && teamQuery.answerText !== 'No vayas') ||
    Boolean(activeDirective);
  const oppLookedWeak = oppCurrentMax < 70 || seen.oppFaceDownCount > 0;
  const canBluffWeak =
    state.trucoLevel === 0 &&
    teamConsultedJuego &&
    !lostBaza1 &&
    oppLookedWeak &&
    trucoStrength >= 22 &&
    trucoStrength < 58 &&
    Math.random() <
      persona.trucoBluffRate *
        (state.bazaIndex === 0 ? 0.12 : wonBaza1 || seen.oppFaceDownCount > 0 ? 0.95 : 0.45);

  const partnerAdjustedThreshold =
    partner && !partner.isBot && partnerProfile.aggression_score < 0.38
      ? 72
      : partner && !partner.isBot && partnerProfile.aggression_score > 0.65
        ? 80
        : 76;
  const trucoThreshold = partnerAdjustedThreshold + persona.aggressionBias;
  const meetsStrengthToCall =
    state.bazaIndex === 0
      ? trucoStrength >= trucoThreshold + 10 && (maxBotPower >= 85 || seen.seenCardBonus >= 8)
      : trucoStrength >= trucoThreshold;

  const canAttemptTruco =
    !state.pendingTruco &&
    state.trucoLevel < 4 &&
    (state.trucoLevel === 0 || state.trucoOwnerTeam === botTeam);

  const humanSaidNoTruco =
    activeDirective === 'no_truco' ||
    (teamQuery?.type === 'juego' &&
      (teamQuery.answerText === 'No vayas' ||
        teamQuery.answerText === 'No tengo nada' ||
        teamQuery.answerText === 'Aún no pegues Truco' ||
        teamQuery.answerText === 'Calma, aún no pegues Truco')) ||
    Boolean(
      state.activeQuery &&
        (state.activeQuery.type === 'vengo' || state.activeQuery.type === 'vengo_fallback') &&
        state.activeQuery.answerText &&
        partner &&
        !partner.isBot
    );
  const humanSaidYesTruco =
    teamQuery?.type === 'juego' &&
    (teamQuery.answerText === '¡Auméntale!' ||
      teamQuery.answerText === '¡Vente / Voy!' ||
      teamQuery.answerText === 'Tengo juego / Vente');

  const botWantsTruco =
    canAttemptTruco &&
    !humanSaidNoTruco &&
    (guaranteedBazaWin ||
      humanSaidYesTruco ||
      (!holdingMonsterToBait &&
        ((state.trucoLevel === 0 &&
          (meetsStrengthToCall ||
            (wonBaza1 && trucoStrength >= 54) ||
            (baza1Parda && maxBotPower >= 85))) ||
          (state.trucoLevel > 0 && state.trucoLevel < 3 && trucoStrength >= 78 && wonBaza1) ||
          (state.trucoLevel === 3 && trucoStrength >= 88 && (wonBaza1 || maxBotPower >= 95)) ||
          canBluffWeak)));

  // In 2v2 Baza 1: consult human partner about Envido BEFORE calling Envido or calling Truco in Baza 1!
  const humanSaidNoEnvido =
    activeDirective === 'no_envido' ||
    (teamQuery?.type === 'envido' &&
      (teamQuery.answerText === 'Aún no envides' ||
        teamQuery.answerText === 'No vayas' ||
        teamQuery.answerText === 'Nada / No ligo'));

  if (
    totalSeats === 4 &&
    partner &&
    !partner.folded &&
    canCheckEnvidoBaza1 &&
    !humanSaidNoEnvido &&
    (!activeDirective || activeDirective === 'no_truco') &&
    !telemetry.botQueriedEnvidoThisHand &&
    (!state.activeQuery || Boolean(state.activeQuery.answerText)) &&
    (!partner.isBot
      ? canInitiateEnvidoByOrder || botWantsTruco || bot.envidoPoints >= 24
      : canInitiateEnvidoByOrder && (bot.envidoPoints >= 24 || Math.random() < persona.envidoBluffRate * 0.65))
  ) {
    return { type: 'ask_query', queryType: 'envido' };
  }

  // Call Envido in Baza 1 (only if no Flor was sung; real strength OR partner Envido report OR slow-play bait)
  const partnerReportedStrongEnvido =
    teamQuery?.type === 'envido' &&
    (teamQuery.answerText === '¡Auméntale!' ||
      teamQuery.answerText === 'Envite Alto' ||
      teamQuery.answerText === 'Envido Alto');

  if (canCheckEnvidoBaza1 && !humanSaidNoEnvido && (canInitiateEnvidoByOrder || partnerReportedStrongEnvido)) {
    let effEnvido = bot.envidoPoints;
    if (bot.peekedPartnerCard && bot.peekedPartnerCard.rank === 7) effEnvido += 1.5;
    if (teamQuery?.type === 'envido' && teamQuery.answerText) {
      const ans = teamQuery.answerText;
      if (ans === '¡Auméntale!' || ans === 'Envite Alto' || ans === 'Envido Alto') effEnvido += 6;
      else if (ans === 'Envite Medio' || ans === 'Envido Medio') effEnvido += 3;
      else if (ans === 'Nada / No ligo') effEnvido -= 2;
      else if (ans === 'No vayas') effEnvido = 0;
    }

    const faltaPts = calculateFaltaPoints(state.scores);
    const minEnvidoToCall =
      partner && !partner.isBot && partnerProfile.aggression_score < 0.38 ? 26 : 28;
    const isBluffingEnvido =
      effEnvido > 0 &&
      effEnvido < 25 &&
      (totalSeats === 2 || Boolean(teamQuery?.type === 'envido' && teamQuery.answerText)) &&
      Math.random() < persona.envidoBluffRate * 0.7;

    if (
      (partnerReportedStrongEnvido && effEnvido >= 25) ||
      effEnvido >= minEnvidoToCall ||
      isBluffingEnvido
    ) {
      if (faltaPts <= 4 && effEnvido >= 31) {
        return { type: 'call_envido', amount: faltaPts, isFalta: true };
      }
      if (effEnvido >= 32 && Math.random() < persona.slowPlayRate) {
        return { type: 'call_envido', amount: 2 };
      }
      const customAmount = isBluffingEnvido
        ? Math.random() < 0.5
          ? 2
          : 3
        : effEnvido >= 33
          ? 5
          : effEnvido >= 31
            ? 3
            : 2;
      return { type: 'call_envido', amount: customAmount };
    }
  }

  // Consult partner BEFORE calling Truco (in ANY baza, mandatory for human partners unless guaranteed win or directive set)
  if (
    botWantsTruco &&
    !guaranteedBazaWin &&
    totalSeats === 4 &&
    partner &&
    !partner.folded &&
    !activeDirective &&
    (!state.activeQuery || Boolean(state.activeQuery.answerText))
  ) {
    if (!partner.isBot) {
      if (teamQuery?.type !== 'juego' || !teamQuery.answerText) {
        return { type: 'ask_query', queryType: 'juego' };
      }
    } else if (
      !telemetry.botQueriedJuegoBazas.includes(state.bazaIndex) &&
      trucoStrength >= 36 &&
      trucoStrength <= 76
    ) {
      return { type: 'ask_query', queryType: 'juego' };
    }
  }

  // Call Truco / Raise Truco
  if (botWantsTruco) {
    return { type: 'call_truco' };
  }

  // If partner told bot "No vengas" on "¿Tengo que ir?", check if bot can actually beat with >= 2;
  // if NOT, come back and ask partner ("No puedo con algo mayor, ¿juego la mayor o paso?")!
  if (
    state.vengoResolvedBaza === state.bazaIndex &&
    state.activeQuery &&
    state.activeQuery.type === 'vengo' &&
    state.activeQuery.answerText === 'No vengas' &&
    state.seats[state.activeQuery.fromSeat]?.team === botTeam &&
    !activeDirective
  ) {
    const sortedAscCheck = [...bot.hand].sort(
      (a, b) => getCardPower(a, state.vira) - getCardPower(b, state.vira)
    );
    const topCard = sortedAscCheck[sortedAscCheck.length - 1];
    const topPower = topCard ? getCardPower(topCard, state.vira) : 0;
    const canHoldWithTwoOrMore =
      topPower >= 65 &&
      (oppCurrentMax < 0 || topPower > oppCurrentMax || (wonBaza1 && topPower === oppCurrentMax));
    if (!canHoldWithTwoOrMore && totalSeats === 4 && partner && !partner.isBot && !partner.folded) {
      return { type: 'ask_query', queryType: 'vengo_fallback' };
    }
  }

  // When bot partner plays BEFORE human partner in 2v2 (Baza 1 & Baza 2 only), ask "¿Tengo que ir?" and wait until human answers!
  if (
    state.bazaIndex < 2 &&
    totalSeats === 4 &&
    partner &&
    !partner.isBot &&
    !partner.folded &&
    !partnerPlayedThisBaza &&
    state.vengoResolvedBaza !== state.bazaIndex &&
    !activeDirective &&
    (!state.activeQuery || Boolean(state.activeQuery.answerText))
  ) {
    return { type: 'ask_query', queryType: 'vengo' };
  }

  // If partner already folded (se fue al mazo) and bot has no viable win & no pending Flor, fold too so the other team wins the round
  if (
    partner &&
    partner.folded &&
    !state.pendingEnvido &&
    !state.pendingFlor &&
    !state.pendingTruco &&
    !state.pendingPrivo &&
    bot.florState !== 'available' &&
    bot.florState !== 'hidden_for_ley' &&
    !guaranteedBazaWin &&
    teamCurrentMax <= oppCurrentMax &&
    ((oppCurrentMax >= 0 &&
      maxBotPower < oppCurrentMax &&
      (lostBaza1 || state.bazaIndex === 2 || maxBotPower < 65)) ||
      (lostBaza1 && maxBotPower < 65 && !activeDirective) ||
      (state.bazaIndex === 0 && maxBotPower < 55 && oppCurrentMax >= 65 && !activeDirective))
  ) {
    return { type: 'fold_mazo' };
  }

  // Choose best card (normal, face-down, or Baza 2 tapada)
  const choice = chooseBotCard(state, botSeat, partnerProfile);
  if (!choice) return null;
  return {
    type: 'play_card',
    cardId: choice.card.id,
    faceDown: choice.faceDown,
    tapada: choice.tapada,
    callTruco: choice.callTruco,
    sayText: choice.sayText,
  };
}

function chooseBotCard(
  state: TrucoGameState,
  botSeat: number,
  partnerProfile: PartnerProfile
): { card: Card; faceDown: boolean; tapada?: boolean; callTruco?: boolean; sayText?: string } | null {
  const bot = state.seats[botSeat];
  if (!bot || bot.hand.length === 0) return null;

  const persona = getBotPersonality(bot.botPersonalityId);
  const sortedAsc = [...bot.hand].sort(
    (a, b) => getCardPower(a, state.vira) - getCardPower(b, state.vira)
  );
  const directive = state.teamDirectives[bot.team];
  const played = state.currentBazaCards;
  const wonBaza1 = state.bazaWinners[0] === bot.team;
  const baza1Parda = state.bazaWinners[0] === 'parda';
  const lostBaza1 =
    state.bazaWinners[0] !== undefined &&
    state.bazaWinners[0] !== bot.team &&
    state.bazaWinners[0] !== 'parda';
  // 1st card (bazaIndex === 0) is ALWAYS visible; 2nd and 3rd cards of ANY player may be played face-down (except in 2nd baza when 1st was parda)
  const canPlayFaceDown =
    state.bazaIndex > 0 &&
    bot.playedCards.length >= 1 &&
    !(state.bazaIndex === 1 && baza1Parda);

  let oppMaxPower = -1;
  for (const p of played) {
    if (p.team !== bot.team) {
      const pwr = getPlayedCardPower(p, state.vira);
      if (pwr > oppMaxPower) oppMaxPower = pwr;
    }
  }

  const activePlayersCount = state.seats.filter((s) => !s.folded).length;
  const remainingSeatsInBaza = activePlayersCount - played.length - 1;

  // Explicit answer from human partner to bot's "¿Voy?" / fallback before bot plays (ignored if a direct order was given)
  const vengoQuery =
    !directive &&
    state.vengoResolvedBaza === state.bazaIndex &&
    state.activeQuery &&
    (state.activeQuery.type === 'vengo' || state.activeQuery.type === 'vengo_fallback') &&
    state.seats[state.activeQuery.fromSeat]?.team === bot.team
      ? state.activeQuery
      : null;

  if (vengoQuery?.type === 'vengo_fallback') {
    if (vengoQuery.answerText === 'Juega la mayor' || vengoQuery.answerText === 'Voy') {
      return { card: sortedAsc[sortedAsc.length - 1], faceDown: false };
    }
    if (vengoQuery.answerText === 'Juega pasando' || vengoQuery.answerText === 'Ven') {
      return {
        card: sortedAsc[0],
        faceDown: vengoQuery.answerText === 'Juega pasando' ? canPlayFaceDown : false,
      };
    }
  }

  const vengoAns = vengoQuery?.type === 'vengo' ? vengoQuery.answerText : undefined;

  if (vengoAns === 'Ven') {
    // "Ven" = play the lowest card you have so partner can take over behind you
    return { card: sortedAsc[0], faceDown: false };
  }
  if (vengoAns === 'Voy') {
    // "Voy" = go ahead and try to win / make primera
    const topCard = sortedAsc[sortedAsc.length - 1];
    const topPower = getCardPower(topCard, state.vira);
    if (oppMaxPower < 0) {
      return {
        card: topCard,
        faceDown: false,
        ...(topPower < 65 ? { sayText: 'No tengo nada' } : {}),
      };
    }
    const winningCards = sortedAsc.filter((c) => getCardPower(c, state.vira) > oppMaxPower);
    if (winningCards.length > 0) {
      const chosen =
        remainingSeatsInBaza > 0
          ? winningCards[winningCards.length - 1]
          : winningCards[0];
      return { card: chosen, faceDown: false };
    }
    const tieWinner = wonBaza1
      ? sortedAsc.find((c) => getCardPower(c, state.vira) === oppMaxPower)
      : undefined;
    if (tieWinner) {
      return { card: tieWinner, faceDown: false };
    }
    return {
      card: sortedAsc[0],
      faceDown: canPlayFaceDown,
      sayText: 'No tengo nada',
    };
  }
  if (vengoAns === 'Juega la mayor') {
    const topCard = sortedAsc[sortedAsc.length - 1];
    const topPower = getCardPower(topCard, state.vira);
    return {
      card: topCard,
      faceDown: false,
      ...(topPower < 65 ? { sayText: 'No tengo nada' } : {}),
    };
  }
  if (vengoAns === 'No vengas') {
    const topCard = sortedAsc[sortedAsc.length - 1];
    const topPower = getCardPower(topCard, state.vira);
    const canHoldWithTwoOrMore =
      topPower >= 65 &&
      (oppMaxPower < 0 || topPower > oppMaxPower || (wonBaza1 && topPower === oppMaxPower));
    if (canHoldWithTwoOrMore) {
      return { card: topCard, faceDown: false };
    }
    return {
      card: sortedAsc[0],
      faceDown: canPlayFaceDown,
      sayText: 'Tengo que ir',
    };
  }

  // Explicit directives from partner (including Truco+play combos):
  if ((directive === 'pasa' || directive === 'pega_truco_pasa') && canPlayFaceDown) {
    return { card: sortedAsc[0], faceDown: true };
  }
  if (
    directive === 'juega_pequeno' ||
    directive === 'pega_truco_pequeno' ||
    (directive as string) === 'ven'
  ) {
    // "Ven" / "Juega bajo" = play the lowest card you hold
    return { card: sortedAsc[0], faceDown: false };
  }
  if (directive === 'juega_alto' || directive === 'pega_truco_alto') {
    const topCard = sortedAsc[sortedAsc.length - 1];
    const topPower = getCardPower(topCard, state.vira);
    const hasHighCard = topPower >= 65; // 2 or better in Venezuelan Truco
    const canBeatBoard =
      oppMaxPower < 0 || topPower > oppMaxPower || (wonBaza1 && topPower === oppMaxPower);

    if (!canBeatBoard) {
      return {
        card: sortedAsc[0],
        faceDown: canPlayFaceDown,
        sayText: 'No tengo nada',
      };
    }
    if (!hasHighCard) {
      return {
        card: topCard,
        faceDown: false,
        sayText: 'No tengo nada',
      };
    }
    return { card: topCard, faceDown: false };
  }

  if (played.length === 0) {
    // Leading the baza
    if (directive === 'voy') {
      const topCard = sortedAsc[sortedAsc.length - 1];
      const topPower = getCardPower(topCard, state.vira);
      return {
        card: topCard,
        faceDown: false,
        ...(topPower < 65 ? { sayText: 'No tengo nada' } : {}),
      };
    }
    if (baza1Parda || lostBaza1) {
      return { card: sortedAsc[sortedAsc.length - 1], faceDown: false };
    }
    // Personality slow-play / trap in Baza 1 when holding Perico/Perica + another solid card
    if (state.bazaIndex === 0 && sortedAsc.length === 3) {
      const topPower = getCardPower(sortedAsc[2], state.vira);
      const midPower = getCardPower(sortedAsc[1], state.vira);
      if (topPower >= 90 && midPower >= 65 && Math.random() < persona.slowPlayRate) {
        return { card: sortedAsc[0], faceDown: false };
      }
    }
    if (wonBaza1 && sortedAsc.length >= 2) {
      const topPower = getCardPower(sortedAsc[sortedAsc.length - 1], state.vira);
      if (topPower >= 88) {
        return { card: sortedAsc[0], faceDown: false };
      }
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

  if (currentWinner === bot.team && remainingSeatsInBaza === 0) {
    return { card: sortedAsc[0], faceDown: canPlayFaceDown };
  }

  if (directive === 'voy') {
    if (currentWinner === bot.team) {
      const teamMax = Math.max(
        ...played
          .filter((p) => p.team === bot.team)
          .map((p) => getPlayedCardPower(p, state.vira)),
        0
      );
      if (teamMax >= 90) {
        return { card: sortedAsc[0], faceDown: canPlayFaceDown };
      }
      const strongest = sortedAsc[sortedAsc.length - 1];
      if (remainingSeatsInBaza > 0 && getCardPower(strongest, state.vira) > teamMax) {
        return { card: strongest, faceDown: false };
      }
      return { card: sortedAsc[0], faceDown: false };
    }

    const beatingCards = sortedAsc.filter((c) => getCardPower(c, state.vira) > oppMaxPower);
    if (beatingCards.length > 0) {
      const chosen =
        remainingSeatsInBaza > 0
          ? beatingCards[beatingCards.length - 1]
          : beatingCards[0];
      return { card: chosen, faceDown: false };
    }
    return {
      card: sortedAsc[0],
      faceDown: canPlayFaceDown,
      sayText: 'No tengo nada',
    };
  }

  if (currentWinner === bot.team) {
    const teamMax = Math.max(
      ...played
        .filter((p) => p.team === bot.team)
        .map((p) => getPlayedCardPower(p, state.vira)),
      0
    );
    if (teamMax >= 80) {
      return { card: sortedAsc[0], faceDown: canPlayFaceDown };
    }
  }

  const beatingCards = sortedAsc.filter((c) => getCardPower(c, state.vira) > oppMaxPower);

  // At the end of Baza 2, bot may play Tapada + Truco (killing card or tactical bluff)
  if (
    state.bazaIndex === 1 &&
    remainingSeatsInBaza === 0 &&
    !state.pendingTruco &&
    state.trucoLevel === 0 &&
    directive !== 'no_truco'
  ) {
    if (beatingCards.length > 0 && Math.random() < 0.32) {
      return { card: beatingCards[0], faceDown: false, tapada: true, callTruco: true };
    }
    if (beatingCards.length === 0 && wonBaza1 && Math.random() < persona.trucoBluffRate * 0.22) {
      return { card: sortedAsc[0], faceDown: false, tapada: true, callTruco: true };
    }
  }

  if (beatingCards.length > 0) {
    if (baza1Parda && remainingSeatsInBaza > 0) {
      return { card: beatingCards[beatingCards.length - 1], faceDown: false };
    }
    // Economy check: avoid wasting Perico/Perica in Baza 1 against weak cards if a mid-high (65..85) already wins
    if (state.bazaIndex === 0 && oppMaxPower < 65) {
      const midWinner = beatingCards.find((c) => {
        const pwr = getCardPower(c, state.vira);
        return pwr >= 65 && pwr < 90;
      });
      if (midWinner) {
        return { card: midWinner, faceDown: false };
      }
    }
    return { card: beatingCards[0], faceDown: false };
  }

  const tieCard = sortedAsc.find((c) => getCardPower(c, state.vira) === oppMaxPower);
  if (tieCard && wonBaza1) {
    return { card: tieCard, faceDown: false };
  }

  return { card: sortedAsc[0], faceDown: canPlayFaceDown };
}
