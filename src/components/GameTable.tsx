import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  Brain,
  Check,
  Copy,
  Flag,
  Layers,
  LogOut,
  MessageSquare,
  Plus,
  RotateCw,
  Send,
  Trash2,
  User,
  UserMinus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  calculateFaltaPoints,
  formatCardName,
  getCardPower,
  getLastTeamPlayerInOrder,
  getPartnerSeat,
  getPlayedCardPower,
} from '../shared/trucoEngine';

import type {
  Card,
  EnvidoQueryAnswer,
  JuegoQueryAnswer,
  KingsUser,
  PartnerProfile,
  PlayerAction,
  TrucoGameState,
} from '../shared/trucoTypes';

import { getShareInviteUrl } from '../utils/apiClient';
import { BotAvatar } from './BotAvatar';
import { BotPickerModal } from './BotPickerModal';
import { MalasBuenasScoreboard } from './MalasBuenasScoreboard';
import { SpanishCard } from './SpanishCard';

interface GameTableProps {
  state: TrucoGameState;
  user: KingsUser;
  profile: PartnerProfile | null;
  muted: boolean;
  errorBanner: string | null;
  onToggleMute: () => void;
  onSendAction: (action: PlayerAction) => void;
  onLeaveTable: () => void;
  onOpenRules: () => void;
  onOpenProfile: () => void;
}

const TABLE_FELT_BG = '/trukings/src/assets/images/table_felt_surface_1796098079048.jpg';

/**
 * Renders La Vira horizontally underneath the dealing deck ("el mazo"),
 * sticking out to the right of the mazo to form a clear "T" silhouette.
 */
function DealerDeckWithVira({
  vira,
  size = 'sm',
  className = '',
}: {
  vira: Card | null;
  size?: 'xs' | 'sm';
  className?: string;
}) {
  if (!vira) return null;

  const isCompact = size === 'xs';
  const viraSize = isCompact ? 'sm' : 'play';

  return (
    <div
      className={`relative inline-flex items-center justify-start select-none shrink-0 ${
        isCompact ? 'h-[84px] w-[108px]' : 'h-[100px] w-[132px]'
      } ${className}`}
      title="Mazo sobre la Vira (en T hacia la derecha)"
    >
      {/* Vira underneath, rotated 90° so its right side sticks out to the right of the Mazo */}
      <div
        className={`absolute top-1/2 -translate-y-1/2 z-0 ${
          isCompact ? 'left-[26px]' : 'left-[32px]'
        }`}
      >
        <div className="rotate-90 drop-shadow-md">
          <SpanishCard card={vira} vira={vira} size={viraSize} />
        </div>
        <span className="absolute -bottom-1 right-0 translate-x-1 rounded bg-[#0B2117]/95 px-1 py-0.5 text-[8px] font-bold text-[#F5C542] whitespace-nowrap border border-[#F5C542]/45 shadow z-20">
          Vira
        </span>
      </div>

      {/* Mazo vertical on top, left/stem of the T */}
      <div className="absolute left-0 top-1/2 -translate-y-1/2 z-10 drop-shadow-2xl">
        <div className="relative">
          <SpanishCard faceDown size={size} className="opacity-95" />
          <div className="absolute inset-0 translate-x-0.5 translate-y-0.5">
            <SpanishCard faceDown size={size} className="shadow-2xl" />
          </div>
        </div>
        <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded bg-[#0B2117]/95 px-1 py-0.5 text-[8px] font-medium text-[#BAC8C0] whitespace-nowrap border border-white/20 z-20">
          Mazo
        </span>
      </div>
    </div>
  );
}

export const GameTable: React.FC<GameTableProps> = ({
  state,
  user,
  muted,
  errorBanner,
  onToggleMute,
  onSendAction,
  onLeaveTable,
  onOpenRules,
  onOpenProfile,
}) => {
  const [feltFailed, setFeltFailed] = useState(false);
  const [envidoModalOpen, setEnvidoModalOpen] = useState(false);
  const [envidoSelectedAmt, setEnvidoSelectedAmt] = useState<number | null>(null);
  const [florModalOpen, setFlorModalOpen] = useState(false);
  const [florEnvidoAmt, setFlorEnvidoAmt] = useState(2);
  const [raiseCustomEnvidoOpen, setRaiseCustomEnvidoOpen] = useState(false);
  const [raiseCustomEnvidoAmt, setRaiseCustomEnvidoAmt] = useState(3);
  const [raiseCustomFlorOpen, setRaiseCustomFlorOpen] = useState(false);
  const [raiseCustomFlorAmt, setRaiseCustomFlorAmt] = useState(3);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const bubbleSeenAtRef = useRef<Map<string, number>>(new Map());
  const [reviewSecondsLeft, setReviewSecondsLeft] = useState(5);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [floatingActionsOpen, setFloatingActionsOpen] = useState(false);
  const [tableChatInput, setTableChatInput] = useState('');
  const [botPickerSeat, setBotPickerSeat] = useState<number | null>(null);

  const [horizontalMode, setHorizontalMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('trukings_horizontal_mode') === '1';
    } catch {
      return false;
    }
  });
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() =>
    typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1280, h: 800 }
  );

  useEffect(() => {
    const updateViewport = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
    };
  }, []);

  const isPortraitViewport = viewport.h > viewport.w;
  const forceRotate = horizontalMode && isPortraitViewport;
  const effectiveWidth = forceRotate ? viewport.h : viewport.w;
  const effectiveHeight = forceRotate ? viewport.w : viewport.h;
  const isLandscape = horizontalMode || !isPortraitViewport;
  const isCompactHeight = effectiveHeight < 520;
  const isMobilePortrait = !isLandscape && effectiveWidth < 640;
  const isCompactPortrait = isMobilePortrait && effectiveHeight < 710;
  const isTallMobilePortrait = isMobilePortrait && effectiveHeight >= 750;
  const isCompactTable = effectiveWidth < 640 || isCompactHeight;

  const toggleHorizontalMode = () => {
    setHorizontalMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('trukings_horizontal_mode', next ? '1' : '0');
      } catch {
        // Ignore storage quota issues
      }
      try {
        const ori = (
          screen as Screen & {
            orientation?: { lock?: (m: string) => Promise<void>; unlock?: () => void };
          }
        ).orientation;
        if (next && ori?.lock) {
          ori.lock('landscape').catch(() => {});
        } else if (!next && ori?.unlock) {
          ori.unlock();
        }
      } catch {
        // Orientation lock unsupported in preview/browser
      }
      return next;
    });
  };

  // Locate viewer's seat (fall back to seat 0 visually only while unseated prompt overlays)
  const rawSeatIdx = state.seats.findIndex((s) => s.id === user.id);
  const isSeated = rawSeatIdx !== -1;
  const mySeatIdx = isSeated ? rawSeatIdx : 0;
  const mySeat = state.seats[mySeatIdx];
  const myTeam = mySeat?.team ?? 0;
  const is2v2 = state.mode === '2v2';
  const partnerIdx = getPartnerSeat(mySeatIdx, state.seats.length);

  const partnerSeatObj = partnerIdx !== null ? state.seats[partnerIdx] : null;

  // Counter-clockwise seating ("sentido anti-reloj"):
  // Bottom (mySeatIdx) -> Right (+1) -> Top (+2) -> Left (+3)
  const topSeatIdx = is2v2 ? (mySeatIdx + 2) % 4 : (mySeatIdx + 1) % 2;
  const rightSeatIdx = is2v2 ? (mySeatIdx + 1) % 4 : null;
  const leftSeatIdx = is2v2 ? (mySeatIdx + 3) % 4 : null;

  const toggleFloatingActions = (force?: boolean) => {
    setFloatingActionsOpen((prev) => {
      const next = typeof force === 'boolean' ? force : !prev;
      if (next !== prev && is2v2 && state.phase === 'PLAYING' && partnerSeatObj?.isBot && !mySeat?.folded) {
        onSendAction({ type: 'hold_partner', hold: next });
      }
      return next;
    });
  };

  useEffect(() => {
    setEnvidoModalOpen(false);
    setEnvidoSelectedAmt(null);
    setFlorModalOpen(false);
    setRaiseCustomEnvidoOpen(false);
    setRaiseCustomFlorOpen(false);
    setSelectedCardId(null);
  }, [
    state.handNumber,
    state.pendingEnvido?.currentStake,
    state.pendingFlor?.currentStake,
    state.turnSeat,
    state.bazaIndex,
  ]);

  useEffect(() => {
    setFloatingActionsOpen(false);
  }, [state.handNumber, state.phase]);

  // Track bubble arrival with client clock to prevent device-vs-server clock skew from hiding replies
  useEffect(() => {
    const now = Date.now();
    const seen = bubbleSeenAtRef.current;
    const activeKeys = new Set<string>();
    for (const b of state.bubbles) {
      const key = `${b.seat}:${b.timestamp}:${b.text}`;
      activeKeys.add(key);
      if (!seen.has(key)) {
        seen.set(key, now);
      }
    }
    for (const key of Array.from(seen.keys())) {
      if (!activeKeys.has(key)) {
        seen.delete(key);
      }
    }
    setNowTs(now);
    if (state.bubbles.length === 0) return;
    const id = setInterval(() => setNowTs(Date.now()), 400);
    return () => clearInterval(id);
  }, [state.bubbles]);

  // Client-clock 5s countdown while all played rounds remain visible on the table
  useEffect(() => {
    if (state.phase !== 'HAND_REVIEW') {
      setReviewSecondsLeft(5);
      return;
    }
    const startedAt = Date.now();
    setReviewSecondsLeft(5);
    const intervalId = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const left = Math.max(1, Math.min(5, Math.ceil((5000 - elapsed) / 1000)));
      setReviewSecondsLeft(left);
    }, 200);
    return () => clearInterval(intervalId);
  }, [state.phase, state.handNumber]);

  const copyRoomCode = () => {
    const inviteUrl = getShareInviteUrl(state.roomCode);
    navigator.clipboard?.writeText(inviteUrl).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const getSeatBubble = (seatNum: number) => {
    const seen = bubbleSeenAtRef.current;
    const list = state.bubbles.filter((b) => {
      if (b.seat !== seatNum) return false;
      const key = `${b.seat}:${b.timestamp}:${b.text}`;
      const localArrival = seen.get(key) ?? nowTs;
      const ttl = b.kind === 'reply' || b.kind === 'query' ? 6500 : 4200;
      return nowTs - localArrival < ttl;
    });
    return list[list.length - 1] || null;
  };

  const getRoleTag = (seatNum: number) => {
    const tags: string[] = [];
    if (state.manoSeat === seatNum) tags.push('Mano');
    if (state.dealerSeat === seatNum) tags.push('Rep.');
    if (is2v2 && partnerIdx === seatNum) tags.push('Comp.');
    return tags.join(' · ');
  };

  const isMyTurn = state.phase === 'PLAYING' && state.turnSeat === mySeatIdx && !mySeat?.folded;
  const isPie = mySeatIdx === state.dealerSeat;
  const oppDeclaredALey = state.seats.some(
    (s) => s.team !== myTeam && !s.folded && s.declaredALey
  );
  const florAlreadySung =
    state.florResolved ||
    Boolean(state.pendingFlor) ||
    Boolean(state.acceptedFlor) ||
    state.seats.some((s) => s.florState === 'sung_entrada' || s.florState === 'sung_ley');

  const canSingFlorLey =
    state.phase === 'PLAYING' &&
    state.bazaIndex === 1 &&
    state.turnSeat === mySeatIdx &&
    mySeat?.playedCards.length === 1 &&
    mySeat?.florState === 'hidden_for_ley' &&
    !state.pendingEnvido &&
    !state.pendingFlor &&
    !state.pendingTruco;

  const lastTeamSeatForEnvido = getLastTeamPlayerInOrder(state.seats, state.manoSeat, myTeam);
  const isLastInTeamForEnvido =
    state.mode === '1v1' ||
    lastTeamSeatForEnvido === null ||
    lastTeamSeatForEnvido === mySeatIdx;

  const canCallEnvidoBase =
    state.phase === 'PLAYING' &&
    isLastInTeamForEnvido &&
    !state.envidoResolved &&
    !state.pendingEnvido &&
    !state.pendingFlor &&
    !florAlreadySung &&
    state.bazaIndex === 0 &&
    mySeat?.playedCards.length === 0 &&
    (isMyTurn || (state.pendingTruco !== null && state.pendingTruco.awaitingTeam === myTeam));

  const canSingFlorEntrada =
    state.phase === 'PLAYING' &&
    state.bazaIndex === 0 &&
    mySeat?.playedCards.length === 0 &&
    mySeat?.hasFlor &&
    mySeat?.florState === 'available' &&
    (isMyTurn ||
      state.pendingEnvido?.awaitingTeam === myTeam ||
      state.pendingTruco?.awaitingTeam === myTeam);

  const canCallTruco =
    isMyTurn &&
    !state.pendingTruco &&
    !state.pendingEnvido &&
    !state.pendingFlor &&
    state.trucoLevel < 4 &&
    (state.trucoLevel === 0 || state.trucoOwnerTeam === myTeam);

  const nextTrucoLabel =
    state.trucoLevel === 0
      ? 'Truco'
      : state.trucoLevel === 1
        ? 'Retruco'
        : state.trucoLevel === 2
          ? 'Vale Nueve'
          : 'La Falta';

  const faltaPts = calculateFaltaPoints(state.scores);

  const renderOpponentSeat = (
    seatIdx: number,
    position: 'top' | 'left' | 'right',
    inlineLandscape = false
  ) => {
    const s = state.seats[seatIdx];
    if (!s) return null;
    const bubble = getSeatBubble(seatIdx);
    const isPartner = is2v2 && seatIdx === partnerIdx;
    const isActiveTurn = state.phase === 'PLAYING' && state.turnSeat === seatIdx;
    const roleTag = getRoleTag(seatIdx);
    const isSideSeat = position === 'left' || position === 'right';

    const bubblePositionClass =
      position === 'top'
        ? 'top-full mt-1 left-1/2 -translate-x-1/2'
        : position === 'left'
          ? '-top-7 left-0'
          : '-top-7 right-0';

    return (
      <div
        className={`relative flex ${
          inlineLandscape || (position === 'top' && isMobilePortrait)
            ? 'flex-row items-center gap-2'
            : 'flex-col items-center gap-0.5 sm:gap-1'
        } ${
          isSideSeat
            ? isMobilePortrait
              ? 'w-[76px] shrink-0'
              : 'w-28 sm:w-36 shrink-0'
            : ''
        }`}
      >
        {bubble && (
          <div
            className={`pointer-events-none absolute ${bubblePositionClass} z-40 w-max max-w-[200px] sm:max-w-[240px] whitespace-normal text-center leading-tight rounded-lg px-2 py-1 text-[10px] sm:text-[11px] font-bold shadow-2xl ${
              bubble.kind === 'query' || bubble.kind === 'reply'
                ? 'border border-[#38BDF8]/75 bg-[#0C2736] text-[#E0F2FE]'
                : 'border border-[#F5C542]/75 bg-[#2B1D0A] text-[#FDE68A]'
            }`}
          >
            {bubble.text}
          </div>
        )}

        <div className="relative flex flex-col items-center gap-0.5">
          <div
            className={`flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] sm:text-xs ${
              isActiveTurn
                ? 'border-[#F5C542] bg-[#213E2C] text-[#F5C542]'
                : isPartner
                  ? 'border-[#34D399]/50 bg-[#123524]/95 text-[#A7F3D0]'
                  : 'border-white/15 bg-[#0D2318]/90 text-[#E3ECE7]'
            }`}
          >
            {s.isBot ? (
              <BotAvatar personalityId={s.botPersonalityId} size="xs" />
            ) : isPartner ? (
              <User className="h-3 w-3 shrink-0" />
            ) : null}
            <span
              className={`${
                isSideSeat && isMobilePortrait
                  ? 'max-w-[54px]'
                  : 'max-w-[74px] sm:max-w-[100px]'
              } truncate font-semibold`}
            >
              {s.name || 'Libre'}
            </span>
            {!s.isBot && s.id && !s.connected && (
              <span className="text-[9px] text-amber-300">· Off</span>
            )}
            {isActiveTurn && <span className="text-[9px] font-bold">· ●</span>}
          </div>

          {roleTag && (
            <span className="text-[9px] leading-none font-medium text-[#BAC8C0]">{roleTag}</span>
          )}
        </div>

        {/* Unplayed cards placed next to the player's badge (like La Gocha) */}
        {s.hand.length > 0 && (
          <div
            className={`flex items-center justify-center ${
              isSideSeat && isMobilePortrait
                ? '-space-x-4'
                : isCompactTable
                  ? '-space-x-3.5'
                  : '-space-x-3'
            }`}
          >
            {s.hand.map((card, idx) => {
              const showPeekedCard =
                isPartner &&
                idx === 0 &&
                state.phase === 'DEALING_PEEK' &&
                mySeat?.peekedPartnerCard;
              return showPeekedCard ? (
                <SpanishCard
                  key={card.id}
                  card={mySeat.peekedPartnerCard!}
                  vira={state.vira}
                  size={isCompactTable ? 'xs' : 'sm'}
                  peekLabel="Vista"
                />
              ) : (
                <SpanishCard
                  key={`${seatIdx}_${idx}`}
                  faceDown
                  size={isCompactTable ? 'xxs' : 'xs'}
                />
              );
            })}
          </div>
        )}
      </div>
    );
  };

  /**
   * Renders a player's persistent played-card stack directly in front of their seat.
   */
  const renderPlayedStack = (seatIdx: number, compact = false) => {
    const s = state.seats[seatIdx];
    if (!s) return null;
    const isSelf = seatIdx === mySeatIdx;
    const useXs = isCompactHeight || (compact && isCompactHeight);
    const usePlayLg = !useXs && (!isCompactTable || isTallMobilePortrait);
    const cardSize = useXs ? 'xs' : usePlayLg ? 'play' : 'sm';
    const stepY = useXs ? 9 : compact ? 9 : 12;
    const stepX =
      state.phase === 'HAND_REVIEW'
        ? useXs
          ? 8
          : usePlayLg
            ? 12
            : 10
        : useXs
          ? 3
          : 4;

    return (
      <div className="flex flex-col items-center shrink-0">
        <div
          className={`relative flex items-start justify-center ${
            useXs
              ? 'h-[94px] w-[56px]'
              : usePlayLg
                ? 'h-[138px] w-[88px] sm:h-[150px] sm:w-[98px]'
                : 'h-[112px] w-[68px]'
          }`}
        >
          {s.playedCards.length === 0 ? (
            <div
              className={`flex items-center justify-center rounded-md border border-dashed border-white/15 bg-black/15 text-[10px] text-[#9FB2A7]/65 ${
                useXs
                  ? 'h-[78px] w-[52px]'
                  : usePlayLg
                    ? 'h-[120px] w-[80px] sm:h-[132px] sm:w-[88px]'
                    : 'h-[96px] w-[64px]'
              }`}
            >
              <span className="max-w-[90%] truncate px-0.5">{s.name.split(' ')[0]}</span>
            </div>
          ) : (
            s.playedCards.map((pc, idx) => {
              const hasHiddenTapada2 = Boolean(
                s.playedCards[1]?.tapada && !s.playedCards[1]?.tapadaRevealed
              );
              const stackOnTapada2 = hasHiddenTapada2 && idx === 2;
              const offsetY = stackOnTapada2 ? 1 * stepY + 3 : idx * stepY;
              const offsetX = stackOnTapada2
                ? 1 * stepX - ((s.playedCards.length - 1) * stepX) / 2
                : idx * stepX - ((s.playedCards.length - 1) * stepX) / 2;
              const isTapadaBlank = Boolean(pc.tapada && !pc.tapadaRevealed);
              const showFaceDown = Boolean(pc.faceDown && !isTapadaBlank);
              const titleText = pc.faceDown
                ? isSelf
                  ? `Pasaste con ${formatCardName(pc.card, state.vira)} (vale 0)`
                  : 'Carta jugada pasando (volteada, vale 0)'
                : isTapadaBlank
                  ? 'Carta tapada de 2.ª (se destapa al terminar el Truco solo si fue aceptado)'
                  : pc.tapada && pc.tapadaRevealed
                    ? `Destapada: ${formatCardName(pc.card, state.vira)}`
                    : formatCardName(pc.card, state.vira);
              return (
                <div
                  key={`${seatIdx}_played_${idx}`}
                  style={{
                    transform: `translate(${offsetX}px, ${offsetY}px)`,
                    zIndex: 10 + idx,
                  }}
                  title={titleText}
                  className="absolute top-0 transition-transform duration-200"
                >
                  <SpanishCard
                    card={pc.card}
                    vira={state.vira}
                    blankWhite={isTapadaBlank}
                    faceDown={showFaceDown}
                    size={cardSize}
                  />
                  {pc.tapada && pc.tapadaRevealed && (
                    <span className="pointer-events-none absolute bottom-1 left-1 z-20 rounded border border-[#34D399]/65 bg-[#0F5132]/95 px-1 py-0.5 text-[8px] font-bold text-[#A7F3D0] shadow">
                      Destapada
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  };

  // Query pending for human to answer
  const queryForMe =
    state.activeQuery &&
    state.activeQuery.toSeat === mySeatIdx &&
    !state.activeQuery.answerText
      ? state.activeQuery
      : null;

  // Query reply answered by partner for my active prompt context
  const partnerAnswerForMe =
    state.activeQuery &&
    state.activeQuery.fromSeat === mySeatIdx &&
    state.activeQuery.answerText
      ? state.activeQuery
      : null;

  const expectedEnvidoResponder = state.pendingEnvido
    ? state.pendingEnvido.deferredToPartnerBySeat !== null &&
      state.pendingEnvido.deferredToPartnerBySeat !== undefined
      ? getPartnerSeat(state.pendingEnvido.deferredToPartnerBySeat, state.seats.length)
      : state.pendingEnvido.responderSeat
    : undefined;

  const envidoHandledByBotResponder =
    expectedEnvidoResponder !== undefined &&
    expectedEnvidoResponder !== null &&
    Boolean(state.seats[expectedEnvidoResponder]?.isBot) &&
    !state.seats[expectedEnvidoResponder]?.folded;

  const trucoHandledByBotResponder =
    state.pendingTruco?.responderSeat !== undefined &&
    Boolean(state.seats[state.pendingTruco.responderSeat]?.isBot) &&
    !state.seats[state.pendingTruco.responderSeat]?.folded;

  const pendingEnvidoForMe =
    state.pendingEnvido &&
    state.pendingEnvido.awaitingTeam === myTeam &&
    !envidoHandledByBotResponder &&
    (state.mode === '1v1' ||
      expectedEnvidoResponder === undefined ||
      expectedEnvidoResponder === null ||
      expectedEnvidoResponder === mySeatIdx)
      ? state.pendingEnvido
      : null;

  const pendingFlorForMe =
    state.pendingFlor &&
    state.pendingFlor.awaitingTeam === myTeam &&
    Boolean(mySeat?.hasFlor)
      ? state.pendingFlor
      : null;

  const pendingTrucoForMe =
    state.pendingTruco &&
    state.pendingTruco.awaitingTeam === myTeam
      ? state.pendingTruco
      : null;

  const pendingPrivoForMe =
    state.pendingPrivo &&
    state.pendingPrivo.awaitingTeam === myTeam
      ? state.pendingPrivo
      : null;

  const myPlayedCardBlocked =
    !isMyTurn ||
    Boolean(state.pendingEnvido || state.pendingFlor || state.pendingTruco || state.pendingPrivo);

  const partnerAnswerStandalone =
    partnerAnswerForMe &&
    !(partnerAnswerForMe.type === 'envido' && pendingEnvidoForMe) &&
    !(partnerAnswerForMe.type === 'juego' && pendingTrucoForMe)
      ? partnerAnswerForMe
      : null;

  const hasFloatingBanner = Boolean(
    state.phase === 'HAND_REVIEW' ||
      queryForMe ||
      partnerAnswerStandalone ||
      pendingFlorForMe ||
      pendingEnvidoForMe ||
      (state.pendingEnvido && state.pendingEnvido.awaitingTeam === myTeam && !envidoHandledByBotResponder) ||
      pendingTrucoForMe ||
      pendingPrivoForMe ||
      (selectedCardId && !myPlayedCardBlocked)
  );

  const canConsultPartnerEnvite =
    is2v2 &&
    partnerSeatObj &&
    !partnerSeatObj.folded &&
    !state.envidoResolved &&
    state.bazaIndex === 0;

  const canConsultPartnerJuego = is2v2 && partnerSeatObj && !partnerSeatObj.folded;

  // Reusable Player Info Text
  const playerInfoStrip = (
    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] leading-tight">
      <span className={`font-semibold ${isMyTurn ? 'text-[#F5C542]' : 'text-[#E3ECE7]'}`}>
        {mySeat?.name} {isMyTurn ? '· Tu turno' : ''}
      </span>
      {getRoleTag(mySeatIdx) && (
        <span className="text-[#9FB2A7]">· {getRoleTag(mySeatIdx)}</span>
      )}
    </div>
  );

  // Reusable Hand Cards (scaled dynamically to guarantee zero vertical clipping)
  const handCardSize = isCompactHeight
    ? 'sm'
    : isMobilePortrait
      ? effectiveHeight >= 740 && effectiveWidth >= 370
        ? 'lg'
        : effectiveHeight >= 590
          ? 'md'
          : 'sm'
      : 'lg';
  const playerHandRow = (
    <div
      className={`flex items-center justify-center ${
        isCompactHeight ? 'gap-2' : isMobilePortrait ? 'gap-2.5 sm:gap-4' : 'gap-4'
      }`}
    >
      {mySeat?.hand.map((card) => (
        <SpanishCard
          key={card.id}
          card={card}
          vira={state.vira}
          size={handCardSize}
          clickable={!myPlayedCardBlocked}
          disabled={myPlayedCardBlocked}
          selected={selectedCardId === card.id}
          onClick={() => {
            setSelectedCardId((curr) => (curr === card.id ? null : card.id));
          }}
        />
      ))}
      {mySeat?.hand.length === 0 && (
        <span className="py-4 text-xs text-[#9FB2A7]">Sin cartas</span>
      )}
    </div>
  );

  // Unified Partner Signals & Queries Panel (consolidated inside the floating action button menu)
  const partnerSignalsBlock =
    is2v2 && partnerSeatObj && state.phase === 'PLAYING' && !mySeat?.folded ? (
      <div className="space-y-1.5 border-t border-white/10 pt-2">
        <div className="flex items-center justify-between gap-1.5 text-[10px] font-semibold text-[#BAE6FD]">
          <span className="truncate">Señas privadas · Solo {partnerSeatObj.name}</span>
          {partnerSeatObj.isBot && state.partnerHoldTeams?.[myTeam] && (
            <span className="rounded bg-[#0E2E3E] px-1.5 py-0.5 text-[9px] text-[#7DD3FC] shrink-0">
              En pausa
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => {
              onSendAction({ type: 'ask_query', queryType: 'vengo' });
              setFloatingActionsOpen(false);
            }}
            className="rounded-md border border-[#38BDF8]/45 bg-[#0E2E3E] px-2 py-1.5 text-[11px] font-semibold text-[#E0F2FE] hover:bg-[#144056]"
          >
            ¿Voy?
          </button>
          <button
            type="button"
            onClick={() => {
              onSendAction({ type: 'ask_query', queryType: 'juego' });
              setFloatingActionsOpen(false);
            }}
            className="rounded-md border border-[#38BDF8]/45 bg-[#0E2E3E] px-2 py-1.5 text-[11px] font-semibold text-[#E0F2FE] hover:bg-[#144056]"
          >
            ¿Qué tienes?
          </button>
          <button
            type="button"
            disabled={state.envidoResolved || state.bazaIndex !== 0}
            onClick={() => {
              onSendAction({ type: 'ask_query', queryType: 'envido' });
              setFloatingActionsOpen(false);
            }}
            className="rounded-md border border-[#38BDF8]/45 bg-[#0E2E3E] px-2 py-1.5 text-[11px] font-semibold text-[#E0F2FE] hover:bg-[#144056] disabled:opacity-35"
          >
            ¿Envite?
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              ['voy', 'Voy (Haz 1.ª)'],
              ['ven', 'Ven'],
              ['no_vengas', 'No vengas'],
              ['juega_alto', 'Juega alto'],
              ['juega_pequeno', 'Juega bajo'],
              ['pasa', 'Juega pasando'],
            ] as const
          ).map(([dir, label]) => (
            <button
              key={dir}
              type="button"
              onClick={() => {
                onSendAction({ type: 'send_directive', directive: dir });
                setFloatingActionsOpen(false);
              }}
              className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold ${
                state.teamDirectives[myTeam] === dir
                  ? dir === 'voy'
                    ? 'border-[#34D399] bg-[#134E36] text-[#A7F3D0]'
                    : 'border-[#F5C542] bg-[#362609] text-[#FDE68A]'
                  : dir === 'voy'
                    ? 'border-[#34D399]/40 bg-[#0F3323] text-[#A7F3D0] hover:bg-[#14432E]'
                    : 'border-white/20 bg-[#123022] text-[#E3ECE7] hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1.5 border-t border-white/10 pt-1.5">
          {(
            [
              ['pega_truco', state.pendingTruco ? 'Sube Truco' : 'Pega Truco'],
              ['pega_truco_alto', 'Truco y Alto'],
              ['pega_truco_pequeno', 'Truco y Bajo'],
              ['pega_truco_pasa', 'Truco y Pasa'],
              ['no_truco', 'Calma, no Truco'],
              ['no_envido', 'Calma, no Envido'],
            ] as const
          ).map(([dir, label]) => {
            const trucoBlocked =
              dir.startsWith('pega_truco') &&
              (state.trucoLevel >= 4 ||
                Boolean(state.pendingTruco && state.pendingTruco.awaitingTeam !== myTeam) ||
                (!state.pendingTruco && state.trucoLevel > 0 && state.trucoOwnerTeam !== myTeam));
            return (
              <button
                key={dir}
                type="button"
                disabled={trucoBlocked}
                onClick={() => {
                  onSendAction({ type: 'send_directive', directive: dir });
                  setFloatingActionsOpen(false);
                }}
                className={`rounded-md border px-2 py-1.5 text-[11px] font-bold disabled:opacity-35 ${
                  state.teamDirectives[myTeam] === dir
                    ? 'border-[#F5C542] bg-[#4D3710] text-[#FDE68A]'
                    : dir === 'no_truco' || dir === 'no_envido'
                      ? 'border-amber-500/40 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50'
                      : 'border-[#D4A843]/45 bg-[#2A200B] text-[#FDE68A] hover:bg-[#3B2C0F]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
    ) : null;

  // Reusable Action Buttons
  const actionControlsBlock = (
    <div
      className={`flex flex-col items-center gap-1.5 ${
        isLandscape && !isMobilePortrait ? 'items-end' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <button
          type="button"
          disabled={!canCallEnvidoBase || Boolean(pendingTrucoForMe)}
          onClick={() => {
            toggleFloatingActions(false);
            setEnvidoSelectedAmt(null);
            setEnvidoModalOpen(true);
          }}
          className="rounded-lg bg-[#1A4732] px-2.5 py-1.5 text-[11px] sm:px-3.5 sm:py-2 sm:text-xs font-bold text-[#F7F4EC] hover:bg-[#225B40] disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap"
        >
          Envido
        </button>

        {/* Ley de Privo Flor (≥21 pts) */}
        {state.scores[myTeam] >= 21 &&
          mySeat?.hasFlor &&
          state.bazaIndex === 0 &&
          mySeat?.playedCards.length === 0 &&
          !state.pendingPrivo &&
          !state.florResolved &&
          !state.pendingFlor && (
            <button
              type="button"
              onClick={() => {
                toggleFloatingActions(false);
                onSendAction({ type: 'pedir_privo_flor' });
              }}
              className="rounded-lg bg-[#D97706] px-2.5 py-1.5 text-[11px] sm:px-3.5 sm:py-2 sm:text-xs font-bold text-[#1F1202] hover:bg-[#F59E0B] whitespace-nowrap shadow-md"
              title="Pedir Flor al adversario (Ley de Privo a 21 o más pts)"
            >
              Pedir Flor (Privo)
            </button>
          )}

        {/* Ley de Privo Envite (23 pts o 22x23 obligado; solo el último en jugar del equipo) */}
        {isLastInTeamForEnvido &&
          (state.scores[myTeam] === 23 ||
            (state.scores[myTeam] === 22 && state.scores[myTeam === 0 ? 1 : 0] === 23)) &&
          state.bazaIndex === 0 &&
          mySeat?.playedCards.length === 0 &&
          !state.pendingPrivo &&
          !state.envidoResolved &&
          !state.pendingEnvido &&
          !mySeat?.hasFlor && (
            <button
              type="button"
              onClick={() => {
                toggleFloatingActions(false);
                onSendAction({ type: 'pedir_privo_envido' });
              }}
              className="rounded-lg bg-[#D97706] px-2.5 py-1.5 text-[11px] sm:px-3.5 sm:py-2 sm:text-xs font-bold text-[#1F1202] hover:bg-[#F59E0B] whitespace-nowrap shadow-md animate-pulse"
              title="Pedir Privo Envite con tu puntuación (Ley de Privo a 23 pts)"
            >
              Pedir Privo Envite
            </button>
          )}

        <button
          type="button"
          disabled={
            isPie ||
            state.phase !== 'PLAYING' ||
            state.bazaIndex !== 0 ||
            state.florResolved ||
            mySeat?.playedCards.length !== 0 ||
            Boolean(mySeat?.declaredALey) ||
            mySeat?.florState === 'sung_entrada' ||
            Boolean(mySeat?.folded)
          }
          onClick={() => {
            toggleFloatingActions(false);
            if (oppDeclaredALey && mySeat?.hasFlor && mySeat?.florState === 'available') {
              setFlorEnvidoAmt(2);
              setFlorModalOpen(true);
            } else {
              onSendAction({ type: 'hide_flor_ley' });
            }
          }}
          title={
            isPie
              ? 'Disponible antes del Pie'
              : oppDeclaredALey
                ? 'Responder Más a Ley (con o sin Flor)'
                : 'Salir A Ley (no requiere tener Flor; puedes jugar Truco y Envido igual)'
          }
          className={`rounded-lg border px-2.5 py-1.5 text-[11px] sm:px-3.5 sm:py-2 sm:text-xs font-bold whitespace-nowrap transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
            mySeat?.declaredALey
              ? 'border-[#F59E0B] bg-[#3B2A0C] text-[#FDE68A]'
              : 'border-[#F59E0B]/45 bg-[#1D2412] text-[#FDE68A] hover:bg-[#2A341A]'
          }`}
        >
          {mySeat?.declaredALey
            ? oppDeclaredALey
              ? 'Más a Ley ✓'
              : 'A Ley ✓'
            : oppDeclaredALey
              ? 'Más a Ley'
              : 'A Ley'}
        </button>

        <button
          type="button"
          disabled={!canCallTruco}
          onClick={() => {
            toggleFloatingActions(false);
            onSendAction({ type: 'call_truco' });
          }}
          className="rounded-lg bg-[#D4A843] px-2.5 py-1.5 text-[11px] sm:px-3.5 sm:py-2 sm:text-xs font-bold text-[#0B2419] hover:bg-[#E4B956] disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap"
        >
          {nextTrucoLabel}
        </button>

        <button
          type="button"
          disabled={(!canSingFlorEntrada || Boolean(pendingEnvidoForMe)) && !canSingFlorLey}
          onClick={() => {
            toggleFloatingActions(false);
            if (canSingFlorLey) {
              onSendAction({ type: 'sing_flor_ley' });
            } else {
              setFlorEnvidoAmt(2);
              setFlorModalOpen(true);
            }
          }}
          title={
            canSingFlorLey
              ? 'Cantar tu Flor guardada A Ley antes de jugar tu 2.ª carta'
              : 'Cantar Flor o envidar tu Flor'
          }
          className="rounded-lg bg-[#F59E0B] px-2.5 py-1.5 text-[11px] sm:px-3.5 sm:py-2 sm:text-xs font-bold text-[#1F1204] hover:bg-[#FBBF24] disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap"
        >
          {canSingFlorLey ? '¡Flor! (A Ley)' : 'Flor'}
        </button>

        {state.phase === 'PLAYING' &&
          !mySeat?.folded &&
          !state.pendingEnvido &&
          !state.pendingFlor &&
          !state.pendingTruco && (
            <button
              type="button"
              onClick={() => {
                toggleFloatingActions(false);
                onSendAction({ type: 'fold_mazo' });
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-transparent px-2 py-1.5 text-[11px] sm:px-3 sm:py-2 sm:text-xs font-medium text-[#CBD8D1] hover:bg-white/10 whitespace-nowrap"
            >
              <Flag className="h-3 w-3" />
              <span>Mazo</span>
            </button>
          )}
      </div>
    </div>
  );

  // Reusable Floating Decision / Card-Flip Overlay
  const floatingPromptsOverlay = hasFloatingBanner && (
    <div
      className={`pointer-events-auto z-30 flex flex-col items-center gap-1.5 w-[96%] max-w-lg mx-auto ${
        isCompactTable ? 'mb-1' : 'mb-1.5'
      }`}
    >
      {queryForMe && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-[#38BDF8]/65 bg-[#0C2736]/96 px-3 py-2 shadow-2xl">
          <span className="text-[11px] sm:text-xs font-semibold text-[#BAE6FD]">
            {state.seats[queryForMe.fromSeat]?.name}: "{queryForMe.questionText}"
          </span>
          {queryForMe.type === 'vengo' ? (
            <>
              <button
                type="button"
                onClick={() => onSendAction({ type: 'answer_query', answer: 'Voy' })}
                className="rounded-lg bg-[#10B981] px-3 py-1.5 text-[11px] font-bold text-[#052318] hover:bg-[#34D399] whitespace-nowrap"
              >
                Voy
              </button>
              <button
                type="button"
                onClick={() => onSendAction({ type: 'answer_query', answer: 'Ven' })}
                className="rounded-lg bg-[#D4A843] px-3 py-1.5 text-[11px] font-bold text-[#0B2419] hover:bg-[#E4B956] whitespace-nowrap"
              >
                Ven
              </button>
              <button
                type="button"
                onClick={() => onSendAction({ type: 'answer_query', answer: 'No vengas' })}
                className="rounded-lg bg-[#0284C7] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#0EA5E9] whitespace-nowrap"
              >
                No vengas
              </button>
            </>
          ) : queryForMe.type === 'vengo_fallback' ? (
            <>
              <button
                type="button"
                onClick={() => onSendAction({ type: 'answer_query', answer: 'Juega la mayor' })}
                className="rounded-lg bg-[#10B981] px-3 py-1.5 text-[11px] font-bold text-[#052318] hover:bg-[#34D399] whitespace-nowrap"
              >
                Juega la mayor
              </button>
              <button
                type="button"
                onClick={() => onSendAction({ type: 'answer_query', answer: 'Juega pasando' })}
                className="rounded-lg bg-[#D4A843] px-3 py-1.5 text-[11px] font-bold text-[#0B2419] hover:bg-[#E4B956] whitespace-nowrap"
              >
                {state.bazaIndex === 0 ? 'Juega la menor' : 'Juega pasando'}
              </button>
            </>
          ) : queryForMe.type === 'juego' ? (
            <>
              {Boolean(state.pendingTruco && state.pendingTruco.awaitingTeam === myTeam) &&
                state.pendingTruco!.level < 4 && (
                  <button
                    type="button"
                    onClick={() => onSendAction({ type: 'answer_query', answer: '¡Auméntale!' })}
                    className="rounded-lg bg-[#D4A843] px-2.5 py-1 text-[11px] font-bold text-[#0B2419] hover:bg-[#E4B956] whitespace-nowrap"
                  >
                    ¡Auméntale!
                  </button>
                )}
              {!state.pendingTruco &&
                state.trucoLevel < 4 &&
                (state.trucoLevel === 0 || state.trucoOwnerTeam === myTeam) && (
                  <button
                    type="button"
                    onClick={() => onSendAction({ type: 'answer_query', answer: '¡Auméntale!' })}
                    className="rounded-lg bg-[#D4A843] px-2.5 py-1 text-[11px] font-bold text-[#0B2419] hover:bg-[#E4B956] whitespace-nowrap"
                  >
                    ¡Pega Truco!
                  </button>
                )}
              <button
                type="button"
                onClick={() => onSendAction({ type: 'answer_query', answer: 'Calma, aún no pegues Truco' })}
                className="rounded-lg border border-amber-400/40 bg-amber-950/70 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-900/70 whitespace-nowrap"
              >
                Calma, aún no pegues Truco
              </button>
              {(['Ven', 'Tengo algo', 'Tengo poco', 'No tengo nada'] as JuegoQueryAnswer[]).map((ans) => (
                <button
                  key={ans}
                  type="button"
                  onClick={() => onSendAction({ type: 'answer_query', answer: ans })}
                  className="rounded-lg bg-[#0284C7] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0EA5E9] whitespace-nowrap"
                >
                  {ans}
                </button>
              ))}
              {Boolean(state.pendingTruco && state.pendingTruco.awaitingTeam === myTeam) && (
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'answer_query', answer: 'No vayas' })}
                  className="rounded-lg border border-red-400/40 bg-red-950/60 px-2.5 py-1 text-[11px] font-semibold text-red-100 hover:bg-red-900/60 whitespace-nowrap"
                >
                  No vayas
                </button>
              )}
            </>
          ) : (
            <>
              {Boolean(
                state.pendingEnvido &&
                  state.pendingEnvido.awaitingTeam === myTeam &&
                  !state.pendingEnvido.isFalta
              ) && (
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'answer_query', answer: '¡Auméntale!' })}
                  className="rounded-lg bg-[#D4A843] px-2.5 py-1 text-[11px] font-bold text-[#0B2419] hover:bg-[#E4B956] whitespace-nowrap"
                >
                  ¡Auméntale!
                </button>
              )}
              {(
                ['Envite Alto', 'Envite Medio', 'Envite Bajo', 'Nada / No ligo'] as EnvidoQueryAnswer[]
              ).map((ans) => (
                <button
                  key={ans}
                  type="button"
                  onClick={() => onSendAction({ type: 'answer_query', answer: ans })}
                  className="rounded-lg bg-[#0284C7] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0EA5E9] whitespace-nowrap"
                >
                  {ans}
                </button>
              ))}
              {Boolean(state.pendingEnvido && state.pendingEnvido.awaitingTeam === myTeam) && (
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'answer_query', answer: 'No vayas' })}
                  className="rounded-lg border border-red-400/40 bg-red-950/60 px-2.5 py-1 text-[11px] font-semibold text-red-100 hover:bg-red-900/60 whitespace-nowrap"
                >
                  No vayas
                </button>
              )}
            </>
          )}
        </div>
      )}

      {partnerAnswerStandalone && (
        <div className="rounded-xl border border-[#38BDF8]/70 bg-[#0C2736]/96 px-3.5 py-2 text-xs font-bold text-[#E0F2FE] shadow-2xl text-center">
          <span className="text-[#7DD3FC]">{partnerSeatObj?.name || 'Compañero'}:</span> &ldquo;
          {partnerAnswerStandalone.answerText}&rdquo;
        </div>
      )}

      {pendingFlorForMe && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-[#D4A843]/70 bg-[#271C0B]/96 px-3 py-2 shadow-2xl">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <span className="text-[11px] sm:text-xs font-semibold text-[#FDE68A]">
              {state.seats[pendingFlorForMe.calledBySeat]?.name} cantó{' '}
              {pendingFlorForMe.level === 3 || pendingFlorForMe.isFalta
                ? `Con Flor Quiero y al Resto (${faltaPts} pts)`
                : pendingFlorForMe.level === 2
                  ? `Con Flor Quiero y Envido (${pendingFlorForMe.currentStake} pts)`
                  : pendingFlorForMe.extraEnvidoStake
                    ? `Tengo Flor y la mía envidada (${pendingFlorForMe.currentStake} pts)`
                    : '¡Flor!'}
            </span>
            <button
              type="button"
              onClick={() => onSendAction({ type: 'accept_flor' })}
              className="rounded-lg bg-[#10B981] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#052318] hover:bg-[#34D399] whitespace-nowrap"
            >
              {pendingFlorForMe.currentStake > 3 ? 'Con Flor Quiero' : 'Con Flor (Sin subir)'}
            </button>
            {mySeat?.hasFlor && pendingFlorForMe.currentStake > 3 && (
              <button
                type="button"
                onClick={() => onSendAction({ type: 'decline_flor' })}
                className="rounded-lg border border-white/20 bg-[#1B2B23] px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-[#E3ECE7] hover:bg-white/10 whitespace-nowrap"
              >
                No quiero (la mía es chica)
              </button>
            )}
            {mySeat?.hasFlor && !pendingFlorForMe.isFalta && pendingFlorForMe.level < 3 && (
              <>
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'raise_flor_envido', addAmount: 2 })}
                  className="rounded-lg bg-[#F59E0B] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#1F1204] hover:bg-[#FBBF24] whitespace-nowrap"
                >
                  Con Flor Quiero y Envido (+2)
                </button>
                <button
                  type="button"
                  onClick={() => setRaiseCustomFlorOpen((v) => !v)}
                  className="rounded-lg border border-[#D4A843]/60 bg-[#3B2A0C] px-2.5 py-1.5 text-[11px] sm:text-xs font-bold text-[#FDE68A] hover:bg-[#4D3710] whitespace-nowrap"
                >
                  Con Flor Quiero y X más
                </button>
              </>
            )}
            {mySeat?.hasFlor && pendingFlorForMe.level < 3 && !pendingFlorForMe.isFalta && (
              <button
                type="button"
                onClick={() => onSendAction({ type: 'raise_flor', level: 3 })}
                className="rounded-lg bg-[#EF4444] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-white hover:bg-[#F87171] whitespace-nowrap"
              >
                Con Flor Quiero y al Resto ({faltaPts})
              </button>
            )}
          </div>

          {raiseCustomFlorOpen && mySeat?.hasFlor && !pendingFlorForMe.isFalta && (
            <div className="flex w-full max-w-sm flex-col gap-2 rounded-xl border border-[#D4A843]/40 bg-[#13291E] p-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#F5C542]">
                  ¿Cuántas más envidas con tu Flor? (+{raiseCustomFlorAmt} pts)
                </span>
                <button
                  type="button"
                  onClick={() => setRaiseCustomFlorOpen(false)}
                  className="text-[#CBD8D1] hover:text-white"
                >
                  ✕
                </button>
              </div>
              <input
                type="range"
                min={1}
                max={Math.max(4, faltaPts)}
                value={raiseCustomFlorAmt}
                onChange={(e) => setRaiseCustomFlorAmt(Number(e.target.value))}
                className="w-full accent-[#D4A843] cursor-pointer"
              />
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                {[1, 3, 4, 5, 6].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setRaiseCustomFlorAmt(amt)}
                    className={`rounded px-2 py-1 text-xs font-bold ${
                      raiseCustomFlorAmt === amt
                        ? 'bg-[#D4A843] text-[#0B2419]'
                        : 'bg-[#1A4732] text-[#E3ECE7]'
                    }`}
                  >
                    +{amt}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    onSendAction({ type: 'raise_flor_envido', addAmount: 0, isFalta: true });
                    setRaiseCustomFlorOpen(false);
                  }}
                  className="rounded bg-[#EF4444] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#F87171]"
                >
                  Al Resto ({faltaPts})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSendAction({ type: 'raise_flor_envido', addAmount: raiseCustomFlorAmt });
                    setRaiseCustomFlorOpen(false);
                  }}
                  className="rounded bg-[#10B981] px-3 py-1 text-xs font-bold text-[#052318] hover:bg-[#34D399]"
                >
                  Con Flor Quiero y {raiseCustomFlorAmt} más
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {pendingEnvidoForMe && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-[#D4A843]/70 bg-[#23190B]/96 px-3 py-2 shadow-2xl">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <span className="text-[11px] sm:text-xs font-semibold text-[#FDE68A]">
              Envido ({pendingEnvidoForMe.currentStake} pts · no quiero: {pendingEnvidoForMe.declineStake})
            </span>
            <button
              type="button"
              onClick={() => onSendAction({ type: 'accept_envido' })}
              className="rounded-lg bg-[#10B981] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#052318] hover:bg-[#34D399] whitespace-nowrap"
            >
              Quiero
            </button>
            <button
              type="button"
              onClick={() => onSendAction({ type: 'decline_envido' })}
              className="rounded-lg border border-white/20 bg-[#1B2B23] px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-[#E3ECE7] hover:bg-white/10 whitespace-nowrap"
            >
              {!isPie && mySeat?.hasFlor ? 'No quiero (A Ley)' : 'No quiero'}
            </button>
            {canConsultPartnerEnvite && (
              <button
                type="button"
                onClick={() => onSendAction({ type: 'ask_query', queryType: 'envido' })}
                className="rounded-lg border border-[#38BDF8]/55 bg-[#0E2A38] px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-[#BAE6FD] hover:bg-[#13384B] whitespace-nowrap"
              >
                ¿Envite? (Comp.)
              </button>
            )}
            {is2v2 &&
              mySeat?.hasFlor &&
              !isPie &&
              pendingEnvidoForMe.deferredToPartnerBySeat !== mySeatIdx && (
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'defer_envido_to_partner' })}
                  className="rounded-lg border border-[#34D399]/40 bg-[#113525] px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-[#A7F3D0] hover:bg-[#164430] whitespace-nowrap"
                >
                  Dejar al comp. (A Ley)
                </button>
              )}
            {!pendingEnvidoForMe.isFalta && (
              <>
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'raise_envido', addAmount: 2 })}
                  className="rounded-lg bg-[#D4A843] px-2.5 py-1.5 text-[11px] sm:text-xs font-bold text-[#0B2419] hover:bg-[#E4B956] whitespace-nowrap"
                >
                  Quiero y Envido (+2)
                </button>
                <button
                  type="button"
                  onClick={() => setRaiseCustomEnvidoOpen((v) => !v)}
                  className="rounded-lg border border-[#D4A843]/60 bg-[#3B2A0C] px-2.5 py-1.5 text-[11px] sm:text-xs font-bold text-[#FDE68A] hover:bg-[#4D3710] whitespace-nowrap"
                >
                  Quiero y X más
                </button>
              </>
            )}
            {canSingFlorEntrada && (
              <button
                type="button"
                onClick={() => onSendAction({ type: 'sing_flor_entrada' })}
                className="rounded-lg bg-[#F59E0B] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#1F1204] hover:bg-[#FBBF24] whitespace-nowrap"
              >
                ¡Flor! (Anular)
              </button>
            )}
          </div>

          {partnerAnswerForMe && partnerAnswerForMe.type === 'envido' && (
            <div className="rounded-md border border-[#38BDF8]/40 bg-[#0E2A38] px-2.5 py-1 text-[11px] font-semibold text-[#E0F2FE]">
              {partnerSeatObj?.name}: "{partnerAnswerForMe.answerText}"
            </div>
          )}

          {raiseCustomEnvidoOpen && !pendingEnvidoForMe.isFalta && (
            <div className="flex w-full max-w-sm flex-col gap-2 rounded-xl border border-[#D4A843]/40 bg-[#13291E] p-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#F5C542]">
                  ¿Cuántas más envidas? (+{raiseCustomEnvidoAmt} pts)
                </span>
                <button
                  type="button"
                  onClick={() => setRaiseCustomEnvidoOpen(false)}
                  className="text-[#CBD8D1] hover:text-white"
                >
                  ✕
                </button>
              </div>
              <input
                type="range"
                min={1}
                max={Math.max(4, faltaPts)}
                value={raiseCustomEnvidoAmt}
                onChange={(e) => setRaiseCustomEnvidoAmt(Number(e.target.value))}
                className="w-full accent-[#D4A843] cursor-pointer"
              />
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                {[1, 3, 4, 5, 6].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setRaiseCustomEnvidoAmt(amt)}
                    className={`rounded px-2 py-1 text-xs font-bold ${
                      raiseCustomEnvidoAmt === amt
                        ? 'bg-[#D4A843] text-[#0B2419]'
                        : 'bg-[#1A4732] text-[#E3ECE7]'
                    }`}
                  >
                    +{amt}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    onSendAction({ type: 'raise_envido', addAmount: 0, isFalta: true });
                    setRaiseCustomEnvidoOpen(false);
                  }}
                  className="rounded bg-[#EF4444] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#F87171]"
                >
                  Falta ({faltaPts})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSendAction({ type: 'raise_envido', addAmount: raiseCustomEnvidoAmt });
                    setRaiseCustomEnvidoOpen(false);
                  }}
                  className="rounded bg-[#10B981] px-3 py-1 text-xs font-bold text-[#052318] hover:bg-[#34D399]"
                >
                  Quiero y {raiseCustomEnvidoAmt} más
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {state.pendingEnvido &&
        state.pendingEnvido.awaitingTeam === myTeam &&
        !pendingEnvidoForMe &&
        !envidoHandledByBotResponder && (
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[#D4A843]/50 bg-[#23190B]/95 px-3 py-1.5 shadow-xl">
            <span className="text-[11px] font-semibold text-[#FDE68A]">
              Envido pendiente · Canta{' '}
              {expectedEnvidoResponder !== undefined && expectedEnvidoResponder !== null
                ? state.seats[expectedEnvidoResponder]?.name
                : 'el último en jugar'}
            </span>
            {canSingFlorEntrada && (
              <button
                type="button"
                onClick={() => onSendAction({ type: 'sing_flor_entrada' })}
                className="rounded-lg bg-[#F59E0B] px-2.5 py-1 text-[11px] font-bold text-[#1F1204] hover:bg-[#FBBF24] whitespace-nowrap"
              >
                ¡Flor! (Anular)
              </button>
            )}
          </div>
        )}

      {pendingPrivoForMe && (
        <div className="flex flex-col items-center gap-1.5 rounded-xl border border-[#D97706]/80 bg-[#251A08]/96 px-3 py-2 shadow-2xl">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <span className="text-[11px] sm:text-xs font-semibold text-[#FDE68A]">
              {pendingPrivoForMe.kind === 'flor'
                ? `${state.seats[pendingPrivoForMe.calledBySeat]?.name} pide Flor (Ley de Privo)`
                : `${state.seats[pendingPrivoForMe.calledBySeat]?.name} pide Privo de Envite con ${pendingPrivoForMe.enviteDeclared} pts`}
            </span>
            {pendingPrivoForMe.kind === 'flor' ? (
              <>
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'respond_privo', response: 'privo_truco' })}
                  className="rounded-lg bg-[#10B981] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#052318] hover:bg-[#34D399] whitespace-nowrap"
                >
                  ¡Privo y Truco!
                </button>
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'respond_privo', response: 'no_flor' })}
                  className="rounded-lg bg-[#D97706] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#1F1202] hover:bg-[#F59E0B] whitespace-nowrap"
                >
                  No hay Flor
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'respond_privo', response: 'privo_truco' })}
                  className="rounded-lg bg-[#10B981] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#052318] hover:bg-[#34D399] whitespace-nowrap"
                >
                  ¡Privo y Truco!
                </button>
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'respond_privo', response: 'son_buenas' })}
                  className="rounded-lg bg-[#D97706] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#1F1202] hover:bg-[#F59E0B] whitespace-nowrap"
                >
                  Son buenas
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {pendingTrucoForMe && (
        <div className="flex flex-col items-center gap-1.5 rounded-xl border border-[#D4A843]/70 bg-[#23190B]/96 px-3 py-2 shadow-2xl">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <span className="text-[11px] sm:text-xs font-semibold text-[#FDE68A]">
              {state.seats[pendingTrucoForMe.calledBySeat]?.name} canta{' '}
              {pendingTrucoForMe.level === 1
                ? 'Truco'
                : pendingTrucoForMe.level === 2
                  ? 'Retruco'
                  : pendingTrucoForMe.level === 3
                    ? 'Vale Nueve'
                    : 'La Falta'}{' '}
              ({pendingTrucoForMe.acceptStake} pts)
            </span>
            <button
              type="button"
              onClick={() => onSendAction({ type: 'accept_truco' })}
              className="rounded-lg bg-[#10B981] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#052318] hover:bg-[#34D399] whitespace-nowrap"
            >
              Quiero
            </button>
            <button
              type="button"
              onClick={() => onSendAction({ type: 'decline_truco' })}
              className="rounded-lg border border-white/20 bg-[#1B2B23] px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-[#E3ECE7] hover:bg-white/10 whitespace-nowrap"
            >
              No quiero
            </button>
            {canConsultPartnerJuego && (
              <button
                type="button"
                onClick={() => onSendAction({ type: 'ask_query', queryType: 'juego' })}
                className="rounded-lg border border-[#38BDF8]/55 bg-[#0E2A38] px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-[#BAE6FD] hover:bg-[#13384B] whitespace-nowrap"
              >
                ¿Qué tienes? (Comp.)
              </button>
            )}
            {pendingTrucoForMe.level < 4 && (
              <button
                type="button"
                onClick={() => onSendAction({ type: 'raise_truco' })}
                className="rounded-lg bg-[#D4A843] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#0B2419] hover:bg-[#E4B956] whitespace-nowrap"
              >
                {pendingTrucoForMe.level === 1
                  ? 'Quiero y Retruco'
                  : pendingTrucoForMe.level === 2
                    ? 'Quiero y Vale Nueve'
                    : 'Quiero y la Falta'}
              </button>
            )}
            {canCallEnvidoBase && (
              <button
                type="button"
                onClick={() => {
                  setEnvidoSelectedAmt(null);
                  setEnvidoModalOpen(true);
                }}
                className="rounded-lg bg-[#2563EB] px-2.5 py-1.5 text-[11px] sm:text-xs font-bold text-white hover:bg-[#3B82F6] whitespace-nowrap"
              >
                Envido primero
              </button>
            )}
          </div>

          {partnerAnswerForMe && partnerAnswerForMe.type === 'juego' && (
            <div className="rounded-md border border-[#38BDF8]/40 bg-[#0E2A38] px-2.5 py-1 text-[11px] font-semibold text-[#E0F2FE]">
              {partnerSeatObj?.name}: "{partnerAnswerForMe.answerText}"
            </div>
          )}
        </div>
      )}

      {selectedCardId &&
        !myPlayedCardBlocked &&
        (() => {
          const selCard = mySeat?.hand.find((c) => c.id === selectedCardId);
          if (!selCard) return null;
          const cannotFlip = state.bazaIndex === 0 || (mySeat?.playedCards.length ?? 0) === 0;
          const activePlayersCount = state.seats.filter((s) => !s.folded).length;
          const canPlayTapada =
            state.phase === 'PLAYING' &&
            state.bazaIndex === 1 &&
            state.currentBazaCards.length === activePlayersCount - 1 &&
            (mySeat?.playedCards.length ?? 0) >= 1;
          const oppMaxBaza2 = Math.max(
            ...state.currentBazaCards
              .filter((p) => p.team !== myTeam)
              .map((p) => getPlayedCardPower(p, state.vira)),
            0
          );
          const selKillsBaza2 = getCardPower(selCard, state.vira) > oppMaxBaza2;
          return (
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[#10B981]/65 bg-[#0D3021]/96 px-3 py-2 shadow-2xl">
              <span className="text-[11px] sm:text-xs font-semibold text-[#A7F3D0]">
                <strong className="text-white">{formatCardName(selCard, state.vira)}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  onSendAction({ type: 'play_card', cardId: selCard.id, faceDown: false });
                  setSelectedCardId(null);
                }}
                className="rounded-lg bg-[#10B981] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#052318] hover:bg-[#34D399] whitespace-nowrap"
              >
                Jugar Normal
              </button>
              {canPlayTapada && (
                <>
                  <button
                    type="button"
                    title="Jugar tapada al final de la 2.ª ronda (solo se destapa al final si se acepta Truco)"
                    onClick={() => {
                      onSendAction({ type: 'play_card', cardId: selCard.id, tapada: true });
                      setSelectedCardId(null);
                    }}
                    className="rounded-lg border border-[#F5C542]/75 bg-[#362609] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#FDE68A] hover:bg-[#4D3710] whitespace-nowrap"
                  >
                    Jugar Tapada ({selKillsBaza2 ? 'Mata' : 'Farol'})
                  </button>
                  {canCallTruco && (
                    <button
                      type="button"
                      title="Jugar carta tapada y cantar Truco de inmediato (se destapa al final solo si aceptan)"
                      onClick={() => {
                        onSendAction({
                          type: 'play_card',
                          cardId: selCard.id,
                          tapada: true,
                          callTruco: true,
                        });
                        setSelectedCardId(null);
                      }}
                      className="rounded-lg bg-[#D4A843] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#0B2419] hover:bg-[#E4B956] whitespace-nowrap"
                    >
                      Tapada y ¡{nextTrucoLabel}!
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                disabled={cannotFlip}
                title={
                  cannotFlip
                    ? 'La primera carta nunca se puede jugar volteada'
                    : 'Jugar carta volteada pasando (vale 0)'
                }
                onClick={() => {
                  onSendAction({ type: 'play_card', cardId: selCard.id, faceDown: true });
                  setSelectedCardId(null);
                }}
                className="rounded-lg border border-[#F5C542]/60 bg-[#2D2009] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#FDE68A] hover:bg-[#3F2C0D] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {cannotFlip ? 'Volteada (1.ª visible)' : 'Jugar Volteada (Pasando)'}
              </button>
              <button
                type="button"
                onClick={() => setSelectedCardId(null)}
                className="rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] sm:text-xs text-[#CBD8D1] hover:bg-white/10"
              >
                ✕
              </button>
            </div>
          );
        })()}

      {state.phase === 'HAND_REVIEW' && (
        <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[#D4A843]/75 bg-[#0C2418]/95 px-3 py-1.5 shadow-2xl">
          <div className="flex items-center gap-1">
            {state.bazaWinners.map((w, idx) => (
              <span
                key={idx}
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                  w === 'parda' || w === 'oculta'
                    ? 'bg-slate-600/70 text-slate-100'
                    : w === myTeam
                      ? 'bg-[#10B981]/30 text-[#6EE7B7] border border-[#10B981]/50'
                      : 'bg-[#F59E0B]/25 text-[#FDE68A] border border-[#F59E0B]/45'
                }`}
              >
                R{idx + 1}:{' '}
                {w === 'oculta'
                  ? 'Tapada'
                  : w === 'parda'
                    ? 'Parda'
                    : w === myTeam
                      ? 'Nos.'
                      : 'Ellos'}
              </span>
            ))}
          </div>
          <span className="font-mono-tabular text-[11px] sm:text-xs font-bold text-[#F5C542]">
            Resultados en {reviewSecondsLeft}s…
          </span>
        </div>
      )}
    </div>
  );

  // Brief 2v2 card-peek banner ONLY during DEALING_PEEK (center felt remains completely clear during play)
  const centerArenaStatus =
    state.phase === 'DEALING_PEEK' && mySeat?.peekedPartnerCard ? (
      <div className="flex flex-wrap items-center justify-center gap-2 rounded-lg border border-[#34D399]/40 bg-[#0F3323]/95 px-2.5 py-1.5 shadow-lg">
        <span className="text-[10px] sm:text-xs text-[#E3ECE7]">
          Mira la 1.ª carta de <strong className="text-[#34D399]">{partnerSeatObj?.name}</strong>
        </span>
        <button
          type="button"
          onClick={() => onSendAction({ type: 'finish_peek' })}
          className="rounded-md bg-[#34D399] px-2.5 py-1 text-[11px] font-bold text-[#072115] hover:bg-[#4ADE80] whitespace-nowrap"
        >
          Comenzar Mano
        </button>
      </div>
    ) : null;

  const rootStyle: React.CSSProperties | undefined = forceRotate
    ? {
        width: `${viewport.h}px`,
        height: `${viewport.w}px`,
        transform: 'translateX(100vw) rotate(90deg)',
        transformOrigin: 'top left',
      }
    : undefined;

  return (
    <div
      style={rootStyle}
      className={`${
        forceRotate ? 'fixed top-0 left-0' : 'relative h-[100dvh] w-full'
      } flex flex-col justify-between overflow-hidden bg-[#091F15] text-[#F7F4EC]`}
    >
      {/* Felt Table Surface Layer (absolute inside container so rotation & no-scroll work properly) */}
      {!feltFailed ? (
        <img
          src={TABLE_FELT_BG}
          alt="Paño verde de mesa de Truco"
          referrerPolicy="no-referrer"
          onError={() => setFeltFailed(true)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
        />
      ) : null}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(18,79,50,0.45)_0%,rgba(8,25,17,0.88)_100%)]" />

      {/* Top Compact HUD */}
      <header
        className={`relative z-20 flex items-center justify-between gap-1 border-b border-white/10 bg-[#0A2016]/95 backdrop-blur-xs shrink-0 ${
          isCompactTable ? 'px-1.5 py-1' : 'px-4 py-2'
        }`}
      >
        <div className="flex items-center gap-1 min-w-0 shrink-0">
          <button
            type="button"
            onClick={copyRoomCode}
            title="Copiar enlace de invitación"
            className={`inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#123022] font-mono-tabular text-[#E7EFEA] hover:bg-[#19422F] whitespace-nowrap active:scale-95 transition-transform ${
              isCompactTable ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-xs'
            }`}
          >
            <span>{copiedCode ? 'OK' : `Mesa ${state.roomCode}`}</span>
            {copiedCode ? (
              <Check className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-[#10B981]" />
            ) : (
              <Copy className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
            )}
          </button>
        </div>

        <div className="shrink-0">
          <MalasBuenasScoreboard scores={state.scores} myTeam={myTeam} />
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleHorizontalMode}
            title={horizontalMode ? 'Cambiar a vista Vertical' : 'Cambiar a vista Horizontal'}
            aria-label={horizontalMode ? 'Vista Vertical' : 'Vista Horizontal'}
            className={`inline-flex items-center justify-center gap-1 rounded-md border text-[11px] font-semibold transition-colors whitespace-nowrap ${
              isCompactTable ? 'h-6 w-6' : 'h-7 px-2 sm:h-8'
            } ${
              horizontalMode
                ? 'border-[#D4A843] bg-[#362609] text-[#FDE68A]'
                : 'border-white/15 bg-[#123022] text-[#E3ECE7] hover:bg-white/10'
            }`}
          >
            <RotateCw className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            {!isMobilePortrait && !isCompactTable && (
              <span>{horizontalMode ? 'Vert' : 'Horiz'}</span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Activar efectos' : 'Silenciar efectos'}
            className={`flex items-center justify-center rounded-md border border-white/15 bg-[#123022] text-[#E3ECE7] hover:bg-white/10 ${
              isCompactTable ? 'h-6 w-6' : 'h-7 w-7 sm:h-8 sm:w-8'
            }`}
          >
            {muted ? (
              <VolumeX className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            ) : (
              <Volume2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowLog((v) => !v)}
            title="Historial de Mano"
            className={`flex items-center justify-center gap-1 rounded-md border border-white/15 bg-[#123022] text-xs font-medium text-[#E3ECE7] hover:bg-white/10 whitespace-nowrap ${
              isCompactTable ? 'h-6 w-6' : 'h-7 w-7 sm:h-8 sm:w-auto sm:px-2.5'
            }`}
          >
            <MessageSquare className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            <span className="hidden md:inline">Registro</span>
          </button>

          <button
            type="button"
            onClick={onOpenProfile}
            title="IA Compañero"
            className={`flex items-center justify-center gap-1 rounded-md border border-white/15 bg-[#123022] text-xs font-medium text-[#E3ECE7] hover:bg-white/10 whitespace-nowrap ${
              isCompactTable ? 'h-6 w-6' : 'h-7 w-7 sm:h-8 sm:w-auto sm:px-2.5'
            }`}
          >
            <Brain className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-[#F5C542]" />
            <span className="hidden md:inline">IA</span>
          </button>

          <button
            type="button"
            onClick={onOpenRules}
            title="Reglas"
            className={`flex items-center justify-center gap-1 rounded-md border border-white/15 bg-[#123022] text-xs font-medium text-[#E3ECE7] hover:bg-white/10 whitespace-nowrap ${
              isCompactTable ? 'h-6 w-6' : 'h-7 w-7 sm:h-8 sm:w-auto sm:px-2.5'
            }`}
          >
            <BookOpen className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            <span className="hidden md:inline">Reglas</span>
          </button>

          <button
            type="button"
            onClick={onLeaveTable}
            title="Abandonar juego (Ir al Lobby)"
            aria-label="Abandonar juego"
            className={`flex items-center justify-center gap-1 rounded-md border border-red-400/40 bg-red-950/60 text-xs font-semibold text-red-200 hover:bg-red-900/60 whitespace-nowrap ${
              isCompactTable ? 'h-6 w-6' : 'h-7 px-2 sm:h-8 sm:px-2.5'
            }`}
          >
            <LogOut className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            <span className="hidden sm:inline">Salir</span>
          </button>
        </div>
      </header>

      {/* Error Toast */}
      {errorBanner && (
        <div className="pointer-events-none absolute top-11 left-1/2 -translate-x-1/2 z-40 rounded-lg border border-amber-400/40 bg-amber-950/95 px-3 py-1.5 text-xs font-semibold text-amber-100 shadow-lg whitespace-nowrap">
          {errorBanner}
        </div>
      )}

      {/* LOBBY STAGING VIEW FOR MULTIPLAYER TABLES */}
      {state.phase === 'LOBBY' ? (
        <main className="relative z-10 mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center overflow-y-auto px-3 py-4">
          <div className="rounded-2xl border border-[#D4A843]/30 bg-[#102C1E]/95 p-4 sm:p-6 shadow-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-[#F5C542]">
                  Sala de Espera · Mesa {state.roomCode}
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-[#CBD8D1]">
                  {isSeated
                    ? 'Elige equipo o asiento, comparte el enlace directo o completa con bots.'
                    : 'Elige en qué equipo quieres jugar o entra directo en un asiento libre.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={copyRoomCode}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A843]/50 bg-[#1A4732] px-3 py-1.5 text-xs font-semibold text-[#FDE68A] hover:bg-[#225B40]"
                >
                  {copiedCode ? (
                    <Check className="h-3.5 w-3.5 text-[#10B981]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedCode ? 'Enlace copiado' : 'Copiar enlace'}</span>
                </button>
                {(state.hostUserId === user.id || isSeated) && (
                  <div className="flex gap-1 rounded-lg bg-[#0A1E14] p-1">
                    <button
                      type="button"
                      onClick={() => onSendAction({ type: 'switch_mode', mode: '1v1' })}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                        state.mode === '1v1'
                          ? 'bg-[#D4A843] text-[#0B2419]'
                          : 'text-[#CBD8D1]'
                      }`}
                    >
                      1 vs 1
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendAction({ type: 'switch_mode', mode: '2v2' })}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                        state.mode === '2v2'
                          ? 'bg-[#D4A843] text-[#0B2419]'
                          : 'text-[#CBD8D1]'
                      }`}
                    >
                      2 vs 2
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {([0, 1] as const).map((teamNum) => {
                const teamSeats = state.seats.filter((s) => s.team === teamNum);
                const isTeamA = teamNum === 0;
                return (
                  <div
                    key={teamNum}
                    className={`rounded-xl border p-3 space-y-2.5 ${
                      isTeamA
                        ? 'border-[#10B981]/35 bg-[#0B251A]'
                        : 'border-[#F59E0B]/35 bg-[#1B1D10]'
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span
                        className={`text-xs sm:text-sm font-bold ${
                          isTeamA ? 'text-[#34D399]' : 'text-[#FBBF24]'
                        }`}
                      >
                        {isTeamA ? 'Equipo A (Verde)' : 'Equipo B (Naranja)'}
                      </span>
                      <span className="text-[11px] text-[#9FB2A7]">
                        {teamSeats.length} {teamSeats.length === 1 ? 'jugador' : 'jugadores'}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {teamSeats.map((s) => {
                        const isMe = s.id === user.id;
                        const canTakeSeat = !isMe && (!s.id || s.isBot);
                        const canManageBot = state.phase === 'LOBBY' && !isMe && (!s.id || s.isBot);
                        return (
                          <div
                            key={s.seat}
                            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 ${
                              isMe
                                ? 'border-[#D4A843] bg-[#163826]'
                                : 'border-white/10 bg-[#0A1E15]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {s.isBot ? (
                                <BotAvatar personalityId={s.botPersonalityId} size="md" />
                              ) : (
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#123022] text-[#CBD8D1]">
                                  <User className="h-4 w-4" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-[11px] text-[#9FB2A7]">
                                  Asiento {s.seat + 1}
                                  {isMe && (
                                    <span className="ml-1.5 font-semibold text-[#F5C542]">(Tú)</span>
                                  )}
                                </div>
                                <div className="mt-0.5 text-sm font-semibold text-[#F7F4EC] truncate">
                                  {s.id ? s.name : 'Asiento Libre'}
                                </div>
                                {s.isBot && s.botArchetype && (
                                  <div className="text-[10px] text-[#7DD3FC]">
                                    {s.botArchetype}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {canTakeSeat && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSendAction({
                                      type: 'join_team',
                                      team: s.team,
                                      seat: s.seat,
                                    })
                                  }
                                  className="rounded-lg bg-[#D4A843] px-2.5 py-1.5 text-[11px] font-bold text-[#0B2419] hover:bg-[#E4B956]"
                                >
                                  {isSeated ? 'Cambiar aquí' : 'Unirme aquí'}
                                </button>
                              )}

                              {canManageBot &&
                                (!s.id ? (
                                  <button
                                    type="button"
                                    onClick={() => setBotPickerSeat(s.seat)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#1A4732] px-2.5 py-1.5 text-[11px] font-semibold text-[#F7F4EC] hover:bg-[#225B40]"
                                  >
                                    <Plus className="h-3 w-3" />
                                    Elegir Bot
                                  </button>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => setBotPickerSeat(s.seat)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-[#1A4732] px-2.5 py-1.5 text-[11px] font-semibold text-[#F7F4EC] hover:bg-[#225B40]"
                                    >
                                      <Bot className="h-3 w-3" />
                                      Cambiar
                                    </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onSendAction({
                                            type: 'configure_seat',
                                            seat: s.seat,
                                            action: 'clear_seat',
                                          })
                                        }
                                        title="Quitar bot"
                                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1.5 text-[11px] text-[#CBD8D1] hover:bg-white/10"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    </>
                                  ))}

                              {state.hostUserId === user.id && s.id && !s.isBot && !isMe && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSendAction({
                                      type: 'kick_player',
                                      seat: s.seat,
                                    })
                                  }
                                  title="Sacar jugador para liberar el puesto"
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-400/40 bg-red-950/50 px-2.5 py-1.5 text-[11px] font-semibold text-red-200 hover:bg-red-900/60"
                                >
                                  <UserMinus className="h-3 w-3" />
                                  <span>Sacar</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
              <button
                type="button"
                onClick={onLeaveTable}
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-[#0A1E14] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#E3ECE7] hover:bg-white/10"
              >
                <LogOut className="h-4 w-4" />
                <span>Menú Principal</span>
              </button>

              {(state.hostUserId === user.id || isSeated) && (
                <button
                  type="button"
                  disabled={state.seats.some((s) => !s.id)}
                  onClick={() => onSendAction({ type: 'start_match' })}
                  className="rounded-xl bg-[#D4A843] px-6 py-2.5 text-sm font-bold text-[#0B2419] hover:bg-[#E4B956] disabled:opacity-45"
                >
                  {state.seats.some((s) => !s.id)
                    ? 'Llena los asientos libres para iniciar'
                    : 'Repartir Primera Mano'}
                </button>
              )}
            </div>
          </div>
        </main>
      ) : (
        /* ACTIVE NO-SCROLL TABLE ARENA */
        <main
          className={`relative z-10 mx-auto flex w-full max-w-[1360px] flex-1 min-h-0 flex-col justify-between overflow-hidden ${
            isCompactTable ? 'px-1.5 py-1' : 'px-4 py-1.5'
          }`}
        >
          {/* 1. TOP OPPONENT (La Gocha style: badge+unplayed side-by-side, played stack in front) */}
          <div className="flex items-center justify-center gap-3 sm:gap-8 shrink-0">
            {state.dealerSeat === topSeatIdx && (
              <DealerDeckWithVira
                vira={state.vira}
                size={isCompactTable && !isTallMobilePortrait ? 'xs' : 'sm'}
              />
            )}
            <div
              className={`flex ${
                isLandscape && isCompactHeight
                  ? 'flex-row items-center gap-2.5'
                  : 'flex-col items-center gap-1'
              }`}
            >
              {renderOpponentSeat(topSeatIdx, 'top', isLandscape && isCompactHeight)}
              {renderPlayedStack(topSeatIdx, isCompactPortrait)}
            </div>
          </div>

          {/* 2. MIDDLE 2v2 ZONE: LEFT SEAT + RIGHT SEAT (Mazo y Vira siempre a la derecha del repartidor) */}
          <div
            className={`w-full shrink-0 ${
              isMobilePortrait
                ? centerArenaStatus
                  ? 'grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1'
                  : 'grid grid-cols-2 items-center gap-1'
                : 'flex items-center justify-between gap-2 sm:gap-5'
            }`}
          >
            {/* Left Seat (+3 counter-clockwise, facing right -> dealer's right is below) */}
            {is2v2 && leftSeatIdx !== null ? (
              <div className="flex flex-col items-start sm:items-center gap-1">
                <div className="flex flex-row items-center justify-start gap-1.5 sm:gap-3">
                  {renderOpponentSeat(leftSeatIdx, 'left')}
                  {renderPlayedStack(leftSeatIdx, isCompactPortrait)}
                </div>
                {state.dealerSeat === leftSeatIdx && (
                  <DealerDeckWithVira vira={state.vira} size="xs" className="self-start ml-1" />
                )}
              </div>
            ) : (
              <div className="w-8 sm:w-20" />
            )}

            {/* Brief Dealing Peek Banner (null during PLAYING) */}
            {centerArenaStatus && (
              <div className="flex flex-col items-center justify-center px-0.5">
                {centerArenaStatus}
              </div>
            )}

            {/* Right Seat (+1 counter-clockwise, facing left -> dealer's right is above) */}
            {is2v2 && rightSeatIdx !== null ? (
              <div className="flex flex-col items-end sm:items-center gap-1">
                {state.dealerSeat === rightSeatIdx && (
                  <DealerDeckWithVira vira={state.vira} size="xs" className="self-end mr-1" />
                )}
                <div className="flex flex-row items-center justify-end gap-1.5 sm:gap-3 w-full">
                  {renderPlayedStack(rightSeatIdx, isCompactPortrait)}
                  {renderOpponentSeat(rightSeatIdx, 'right')}
                </div>
              </div>
            ) : (
              <div className="w-8 sm:w-20" />
            )}
          </div>

          {/* 3. BOTTOM HUMAN ZONE: Floating Decisions + Your Played Stack (in front) + Unplayed Hand (completely visible) */}
          <div className="relative flex flex-col items-center gap-1 shrink-0 w-full">
            {/* Floating Bubble for Player's own latest canto */}
            {(() => {
              const myBubble = getSeatBubble(mySeatIdx);
              return myBubble ? (
                <div
                  className={`pointer-events-none z-30 max-w-[260px] rounded-lg px-3 py-1 text-center text-xs font-bold shadow-xl ${
                    myBubble.kind === 'query' || myBubble.kind === 'reply'
                      ? 'border border-[#38BDF8]/60 bg-[#0E2A38] text-[#E0F2FE]'
                      : 'border border-[#F5C542] bg-[#2B1D0A] text-[#FDE68A]'
                  }`}
                >
                  {myBubble.text}
                </div>
              ) : null;
            })()}

            {/* Anchored Decision / Card Flip Banner (overlays cleanly without pushing scroll) */}
            {hasFloatingBanner && (
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 w-full flex justify-center pointer-events-none z-30">
                {floatingPromptsOverlay}
              </div>
            )}

            {isLandscape && isCompactHeight ? (
              /* LANDSCAPE / HORIZONTAL COMPACT PHONE TRAY: Your Played Stack + Vira (to dealer's right) + Hand + Buttons */
              <div className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0B2117]/92 px-2.5 py-1.5 backdrop-blur-xs">
                <div className="flex items-center gap-2 shrink-0">
                  {renderPlayedStack(mySeatIdx, true)}
                  {state.dealerSeat === mySeatIdx && (
                    <DealerDeckWithVira vira={state.vira} size="xs" />
                  )}
                </div>

                <div className="flex flex-col items-center gap-1 shrink-0">
                  {playerInfoStrip}
                  {playerHandRow}
                </div>

                <div className="flex-1 flex items-center justify-end gap-1.5 min-w-0">
                  {actionControlsBlock}
                  {isSeated && (
                    <button
                      type="button"
                      onClick={() => toggleFloatingActions()}
                      aria-label="Señas y mensaje a la mesa"
                      title={
                        partnerSignalsBlock
                          ? 'Señas al compañero y decir a todos'
                          : 'Decir mensaje a toda la mesa'
                      }
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#D4A843] to-[#B8860B] text-[#0B2419] shadow-lg ring-1 ring-white/30 hover:scale-105 transition-transform"
                    >
                      {floatingActionsOpen ? (
                        <X className="h-4 w-4" />
                      ) : (
                        <Layers className="h-4 w-4" />
                      )}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {/* In front of player: Played stack + Vira/Mazo to the RIGHT of the dealer */}
                <div className="flex items-center justify-center gap-4 sm:gap-10">
                  {renderPlayedStack(mySeatIdx, isCompactPortrait)}
                  {state.dealerSeat === mySeatIdx && (
                    <DealerDeckWithVira
                      vira={state.vira}
                      size={isCompactTable && !isTallMobilePortrait ? 'xs' : 'sm'}
                    />
                  )}
                </div>

                {/* Bottom Unplayed Hand Tray (guaranteed to fit 100% inside portrait viewport without clipping) */}
                <div
                  className={`flex w-full max-w-4xl rounded-2xl border border-white/15 bg-[#0B2117]/96 backdrop-blur-md shadow-2xl ${
                    isLandscape
                      ? 'flex-row items-end justify-between gap-3 px-4 py-2'
                      : `flex-col items-center gap-1.5 py-2 ${
                          state.phase === 'PLAYING' ? 'pl-2 pr-14 sm:px-4' : 'px-2.5'
                        }`
                  }`}
                >
                  <div
                    className={`flex flex-col items-center gap-1 ${
                      isLandscape ? 'items-start w-full' : 'w-full'
                    }`}
                  >
                    {playerInfoStrip}
                    {playerHandRow}
                  </div>

                  {isLandscape && (
                    <div className="flex items-end gap-2 max-w-[500px]">
                      {actionControlsBlock}
                      {isSeated && (
                        <button
                          type="button"
                          onClick={() => toggleFloatingActions()}
                          aria-label="Señas y mensaje a la mesa"
                          title={
                            partnerSignalsBlock
                              ? 'Señas al compañero y decir a todos'
                              : 'Decir mensaje a toda la mesa'
                          }
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#D4A843] to-[#B8860B] text-[#0B2419] shadow-lg ring-1 ring-white/30 hover:scale-105 transition-transform"
                        >
                          {floatingActionsOpen ? (
                            <X className="h-4 w-4" />
                          ) : (
                            <Layers className="h-4 w-4" />
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Icon-only Floating Action Button (FAB) + Consolidated Cantos, Partner Signals & Public Table Message */}
            {((!isLandscape && state.phase === 'PLAYING') ||
              (isLandscape && floatingActionsOpen && isSeated)) && (
              <div className="fixed bottom-3 right-3 sm:bottom-5 sm:right-5 z-40 flex flex-col items-end gap-2">
                {floatingActionsOpen && (
                  <div className="flex max-h-[72dvh] w-72 flex-col gap-2 overflow-y-auto rounded-2xl border border-[#D4A843]/55 bg-[#0B2117]/98 p-3 shadow-2xl backdrop-blur-md">
                    <div className="flex items-center justify-between border-b border-white/10 pb-1.5 text-xs font-bold text-[#F5C542]">
                      <span>
                        {!isLandscape
                          ? 'Cantos, Señas y Voz'
                          : partnerSignalsBlock
                            ? 'Señas y Mensaje'
                            : 'Mensaje a la Mesa'}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleFloatingActions(false)}
                        aria-label="Cerrar menú"
                        className="rounded px-1.5 py-0.5 text-xs text-[#CBD8D1] hover:bg-white/10 hover:text-white"
                      >
                        ✕
                      </button>
                    </div>

                    {/* Betting cantos (shown in portrait FAB) */}
                    {!isLandscape && (
                      <div className="flex flex-wrap justify-center gap-1.5">
                        {actionControlsBlock}
                      </div>
                    )}

                    {/* All partner queries & directives (consolidated from old partner seat menu) */}
                    {partnerSignalsBlock}

                    {/* Public message to everyone at the table */}
                    {isSeated && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const clean = tableChatInput.trim();
                          if (!clean) return;
                          onSendAction({ type: 'chat_message', text: clean });
                          setTableChatInput('');
                          toggleFloatingActions(false);
                        }}
                        className="flex items-center gap-1.5 border-t border-white/10 pt-2"
                      >
                        <input
                          type="text"
                          maxLength={120}
                          value={tableChatInput}
                          onChange={(e) => setTableChatInput(e.target.value)}
                          placeholder="Decir algo a todos..."
                          className="min-w-0 flex-1 rounded-lg border border-white/20 bg-[#0A1E14] px-2.5 py-1.5 text-xs text-[#F7F4EC] placeholder:text-[#9FB2A7]/70 focus:border-[#D4A843] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={!tableChatInput.trim()}
                          aria-label="Decir a todos"
                          title="Enviar mensaje a toda la mesa"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#D4A843] text-[#0B2419] hover:bg-[#E4B956] disabled:opacity-40"
                        >
                          <Send className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    )}

                    {/* Host-only: kick another human player so someone else can join */}
                    {state.hostUserId === user.id &&
                      state.seats.some((s) => s.id && !s.isBot && s.id !== user.id) && (
                        <div className="space-y-1.5 border-t border-white/10 pt-2">
                          <div className="text-[10px] font-semibold text-[#FDE68A]">
                            Jugadores en mesa (Creador)
                          </div>
                          <div className="space-y-1">
                            {state.seats
                              .filter((s) => s.id && !s.isBot && s.id !== user.id)
                              .map((s) => (
                                <div
                                  key={s.seat}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0A1E14] px-2 py-1"
                                >
                                  <span className="truncate text-[11px] text-[#E3ECE7]">
                                    {s.name}{' '}
                                    <span className="text-[10px] text-[#9FB2A7]">
                                      (Eq. {s.team === 0 ? 'A' : 'B'})
                                    </span>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSendAction({ type: 'kick_player', seat: s.seat });
                                      toggleFloatingActions(false);
                                    }}
                                    className="inline-flex items-center gap-1 rounded border border-red-400/40 bg-red-950/60 px-2 py-0.5 text-[10px] font-bold text-red-200 hover:bg-red-900/70 shrink-0"
                                  >
                                    <UserMinus className="h-3 w-3" />
                                    <span>Sacar</span>
                                  </button>
                                </div>
                              ))}
                          </div>
                        </div>
                      )}

                    {/* Leave match & go back to Lobby */}
                    <div className="border-t border-white/10 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          toggleFloatingActions(false);
                          onLeaveTable();
                        }}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-400/35 bg-red-950/50 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-900/60"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Abandonar juego (Ir al Lobby)</span>
                      </button>
                    </div>
                  </div>
                )}

                {!isLandscape && (
                  <button
                    type="button"
                    onClick={() => toggleFloatingActions()}
                    aria-label={floatingActionsOpen ? 'Cerrar opciones' : 'Cantar, señas y decir'}
                    title="Cantos, señas y decir a todos"
                    className="relative flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[#D4A843] to-[#B8860B] text-[#0B2419] shadow-2xl ring-2 ring-white/35 hover:scale-105 active:scale-95 transition-transform"
                  >
                    {floatingActionsOpen ? (
                      <X className="h-5 w-5 stroke-[2.5]" />
                    ) : (
                      <Layers className="h-5 w-5 stroke-[2.2]" />
                    )}
                    {(state.pendingTruco ||
                      state.pendingEnvido ||
                      state.pendingFlor ||
                      state.pendingPrivo ||
                      state.partnerHoldTeams?.[myTeam]) && (
                      <span className="absolute -top-0.5 -right-0.5 flex h-3 w-3 rounded-full bg-red-500 ring-2 ring-[#0B2117] animate-pulse" />
                    )}
                  </button>
                )}
              </div>
            )}
          </div>
        </main>
      )}

      {/* Optional Slide-out Hand Log */}
      {showLog && (
        <aside className="absolute right-3 top-12 z-40 w-68 sm:w-72 rounded-xl border border-white/15 bg-[#0C2217]/96 p-3.5 shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 pb-2 text-xs font-semibold text-[#F5C542]">
            <span>Historial de Mano</span>
            <button
              type="button"
              onClick={() => setShowLog(false)}
              className="text-[#CBD8D1] hover:text-white"
            >
              Cerrar
            </button>
          </div>
          <div className="mt-2 max-h-56 space-y-1.5 overflow-y-auto text-xs text-[#CBD8D1]">
            {state.logs.map((l) => (
              <div key={l.id} className="leading-snug">
                {l.text}
              </div>
            ))}
          </div>
        </aside>
      )}

      {/* HAND END / MATCH END SUMMARY MODAL */}
      {(state.phase === 'HAND_END' || state.phase === 'MATCH_END') && state.handSummary && (
        <div
          className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92%] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#D4A843]/40 bg-[#102B1D] p-4 sm:p-6 text-[#F7F4EC] shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h2 className="font-display text-lg sm:text-2xl font-bold text-[#F5C542]">
                  {state.phase === 'MATCH_END'
                    ? state.matchWinnerTeam === myTeam
                      ? '¡Victoria en la Partida (24 pts)!'
                      : 'Partida Finalizada'
                    : `Mano #${state.handNumber} — ${state.handSummary.reason}`}
                </h2>
                <p className="mt-0.5 text-xs sm:text-sm text-[#CBD8D1]">
                  Marcador: Nosotros {state.scores[myTeam]} · Ellos{' '}
                  {state.scores[myTeam === 0 ? 1 : 0]} (a 24 pts)
                </p>
              </div>
            </div>

            {/* Points Breakdown */}
            <div className="space-y-1 rounded-xl bg-[#0B2016] p-3 text-xs sm:text-sm">
              {state.handSummary.pointsAwarded.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between">
                  <span className="text-[#E3ECE7]">
                    {item.team === myTeam ? 'Nosotros' : 'Ellos'} · {item.label}
                  </span>
                  <span className="font-mono-tabular font-bold text-[#F5C542]">
                    +{item.points} pts
                  </span>
                </div>
              ))}
            </div>

            {/* Revealed Envite / Flor (only shown when accepted; rival only shows if strictly greater than presented) */}
            {state.handSummary.revealedEnvites && state.handSummary.revealedEnvites.length > 0 ? (
              <div className="flex flex-col gap-2.5 rounded-xl border border-[#D4A843]/35 bg-[#0D251A] p-3 sm:p-4">
                <div className="text-xs font-semibold text-[#F5C542]">
                  {state.handSummary.revealedEnvites.some((e) => e.kind === 'flor')
                    ? state.handSummary.revealedEnvites.length > 1
                      ? 'Cartas de Flor en disputa'
                      : 'Flor ganadora'
                    : state.handSummary.revealedEnvites.length > 1
                      ? 'Cartas del Envite (se superó el envite presentado)'
                      : 'Envite presentado («Son buenas» del rival)'}
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {state.handSummary.revealedEnvites.map((entry, idx) => (
                    <div
                      key={`${entry.seat}_${idx}`}
                      className={`flex flex-col gap-2 rounded-lg border p-2.5 ${
                        entry.isWinner
                          ? 'border-[#10B981]/60 bg-[#0F3122]'
                          : 'border-white/10 bg-[#0A1E15]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 text-xs">
                        <span className="font-semibold text-[#E3ECE7] truncate">
                          {entry.name} ({entry.team === myTeam ? 'Nosotros' : 'Ellos'})
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {entry.isWinner && (
                            <span className="rounded bg-[#10B981]/25 px-1.5 py-0.5 text-[10px] font-bold text-[#6EE7B7]">
                              Ganador
                            </span>
                          )}
                          <span className="font-mono-tabular font-bold text-[#F5C542]">
                            {entry.points} pts
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {entry.cards.map((c) => (
                          <SpanishCard key={c.id} card={c} vira={state.vira} size="sm" />
                        ))}
                      </div>
                    </div>
                  ))}
                  {state.handSummary.revealedEnvites.length === 1 &&
                    state.handSummary.revealedEnvites[0].kind === 'envido' && (
                      <div className="flex flex-col justify-center rounded-lg border border-white/10 bg-[#0A1E15] p-3 text-xs text-[#CBD8D1]">
                        <span className="font-semibold text-[#E3ECE7]">
                          {state.handSummary.revealedEnvites[0].team === myTeam
                            ? 'Ellos dijeron «Son buenas»'
                            : 'Nosotros dijimos «Son buenas»'}
                        </span>
                        <p className="mt-1 text-[11px] leading-relaxed text-[#9FB2A7]">
                          Al no superar los {state.handSummary.revealedEnvites[0].points} pts presentados, sus cartas pasadas u ocultas no se muestran.
                        </p>
                      </div>
                    )}
                </div>
              </div>
            ) : (
              <p className="rounded-xl border border-white/10 bg-[#0D251A] px-3 py-2.5 text-xs text-[#CBD8D1]">
                Sin envite querido ni flor: las cartas pasadas o no jugadas permanecen ocultas.
              </p>
            )}

            {/* Revealed Tapada card in Baza 2 (ONLY shown if Truco was accepted) */}
            {(() => {
              const baza2 = state.allBazasCards[1] ?? [];
              const revealedTapadas = baza2.filter((p) => p.tapada && p.tapadaRevealed);
              if (revealedTapadas.length === 0) return null;
              return (
                <div className="flex flex-col gap-2 rounded-xl border border-[#34D399]/40 bg-[#0B251A] p-3">
                  <div className="text-xs font-semibold text-[#6EE7B7]">
                    Carta Tapada Destapada (Truco aceptado)
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {revealedTapadas.map((tp, idx) => {
                      const rivalMaxBaza2 = Math.max(
                        ...baza2
                          .filter((c) => c.team !== tp.team)
                          .map((c) => getPlayedCardPower(c, state.vira)),
                        0
                      );
                      const tapadaPwr = getCardPower(tp.card, state.vira);
                      const didKill = rivalMaxBaza2 <= 0 || tapadaPwr > rivalMaxBaza2;
                      return (
                        <div key={`${tp.seat}_${idx}`} className="flex items-center gap-2.5">
                          <SpanishCard card={tp.card} vira={state.vira} size="sm" />
                          <div className="text-xs">
                            <div className="font-semibold text-[#E3ECE7]">
                              {state.seats[tp.seat]?.name} ({tp.team === myTeam ? 'Nosotros' : 'Ellos'})
                            </div>
                            <div className="text-[#CBD8D1]">
                              {formatCardName(tp.card, state.vira)}
                            </div>
                            <div
                              className={`text-[11px] font-bold ${
                                didKill ? 'text-[#6EE7B7]' : 'text-[#FDE68A]'
                              }`}
                            >
                              {didKill ? '¡Mató la 2.ª baza!' : 'No mataba (era farol)'}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            <div className="flex items-center justify-end gap-2.5 border-t border-white/10 pt-3">
              <button
                type="button"
                onClick={onLeaveTable}
                className="rounded-lg border border-white/20 px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#E3ECE7] hover:bg-white/10"
              >
                Volver al Lobby
              </button>
              {state.phase === 'MATCH_END' ? (
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'rematch' })}
                  className="rounded-lg bg-[#D4A843] px-4 py-2 text-xs sm:text-sm font-bold text-[#0B2419] hover:bg-[#E4B956]"
                >
                  Jugar Revancha
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'next_hand' })}
                  className="rounded-lg bg-[#D4A843] px-4 py-2 text-xs sm:text-sm font-bold text-[#0B2419] hover:bg-[#E4B956]"
                >
                  Siguiente Mano
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ENVIDO AMOUNT SELECTION MODAL (before singing) */}
      {envidoModalOpen && canCallEnvidoBase && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92%] w-full max-w-md overflow-y-auto rounded-2xl border border-[#D4A843]/55 bg-[#102E20] p-4 sm:p-5 text-[#F7F4EC] shadow-2xl space-y-3.5">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-[#F5C542]">
                  Cantar Envido
                </h3>
                <p className="text-[11px] sm:text-xs text-[#CBD8D1]">
                  Elige cuántas deseas envidar o presiona directo para cantar solo Envido (2 pts).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEnvidoModalOpen(false)}
                className="rounded-lg px-2 py-1 text-xs text-[#CBD8D1] hover:bg-white/10"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#A7F3D0] font-semibold">
                  {envidoSelectedAmt === null
                    ? 'Selección actual: Solo Envido (2 pts)'
                    : envidoSelectedAmt >= faltaPts
                      ? `Selección actual: La Falta Envido (${faltaPts} pts)`
                      : `Selección actual: Envido de ${envidoSelectedAmt} pts`}
                </span>
                {envidoSelectedAmt !== null && (
                  <button
                    type="button"
                    onClick={() => setEnvidoSelectedAmt(null)}
                    className="text-[11px] text-[#F5C542] hover:underline"
                  >
                    Solo Envido
                  </button>
                )}
              </div>

              <input
                type="range"
                min={2}
                max={Math.max(4, faltaPts)}
                value={envidoSelectedAmt ?? 2}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setEnvidoSelectedAmt(val <= 2 ? null : val);
                }}
                className="w-full accent-[#D4A843] cursor-pointer"
              />

              <div className="flex flex-wrap items-center gap-1.5">
                {[3, 4, 5, 6, 8, 10].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() =>
                      setEnvidoSelectedAmt((curr) => (curr === amt ? null : amt))
                    }
                    className={`rounded-lg px-2.5 py-1.5 font-mono-tabular text-xs font-bold transition-colors ${
                      envidoSelectedAmt === amt
                        ? 'bg-[#D4A843] text-[#0B2419]'
                        : 'bg-[#1A4732] text-[#F7F4EC] hover:bg-[#225B40]'
                    }`}
                  >
                    {amt} pts
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setEnvidoSelectedAmt((curr) => (curr === faltaPts ? null : faltaPts))
                  }
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                    envidoSelectedAmt !== null && envidoSelectedAmt >= faltaPts
                      ? 'bg-[#EF4444] text-white ring-2 ring-[#FDE68A]'
                      : 'bg-[#7F1D1D] text-[#FEE2E2] hover:bg-[#991B1B]'
                  }`}
                >
                  La Falta ({faltaPts})
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-white/10 pt-3">
              <button
                type="button"
                onClick={() => setEnvidoModalOpen(false)}
                className="rounded-lg border border-white/20 px-3.5 py-2 text-xs font-semibold text-[#CBD8D1] hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const amt = envidoSelectedAmt ?? 2;
                  onSendAction({
                    type: 'call_envido',
                    amount: amt,
                    isFalta: envidoSelectedAmt !== null && envidoSelectedAmt >= faltaPts,
                  });
                  setEnvidoModalOpen(false);
                }}
                className="rounded-lg bg-[#D4A843] px-4 py-2 text-xs font-bold text-[#0B2419] hover:bg-[#E4B956]"
              >
                {envidoSelectedAmt === null
                  ? 'Cantar ¡Envido!'
                  : envidoSelectedAmt >= faltaPts
                    ? `Cantar ¡Falta Envido!`
                    : `Cantar ¡Envido ${envidoSelectedAmt}!`}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* FLOR / MÁS A LEY OPTIONS MODAL */}
      {florModalOpen && canSingFlorEntrada && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92%] w-full max-w-md overflow-y-auto rounded-2xl border border-[#F59E0B]/55 bg-[#102E20] p-4 sm:p-5 text-[#F7F4EC] shadow-2xl space-y-3.5">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-[#F5C542]">
                  {oppDeclaredALey && !isPie ? 'Cantar ¡Flor! o Responder a Ley' : 'Cantar ¡Flor!'}
                </h3>
                <p className="text-[11px] sm:text-xs text-[#CBD8D1]">
                  {oppDeclaredALey && !isPie
                    ? 'Canta tu Flor, envida tu Flor o responde Más a Ley al rival.'
                    : 'Canta tu Flor o envida tu Flor si otro jugador también tiene.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFlorModalOpen(false)}
                className="rounded-lg px-2 py-1 text-xs text-[#CBD8D1] hover:bg-white/10"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => {
                  onSendAction({ type: 'sing_flor_entrada' });
                  setFlorModalOpen(false);
                }}
                className="w-full rounded-xl bg-[#F59E0B] px-4 py-2.5 text-xs sm:text-sm font-bold text-[#1F1204] hover:bg-[#FBBF24]"
              >
                Cantar ¡Flor! (3 pts)
              </button>

              <div className="rounded-xl border border-[#D4A843]/35 bg-[#0B2217] p-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#FDE68A]">
                    Tengo Flor y la mía envidada (+{florEnvidoAmt} pts)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[2, 3, 4, 5, 6].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setFlorEnvidoAmt(amt)}
                      className={`rounded-lg px-2.5 py-1 font-mono-tabular text-xs font-bold transition-colors ${
                        florEnvidoAmt === amt
                          ? 'bg-[#D4A843] text-[#0B2419]'
                          : 'bg-[#1A4732] text-[#F7F4EC] hover:bg-[#225B40]'
                      }`}
                    >
                      +{amt}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      onSendAction({ type: 'sing_flor_entrada', envidoAmount: 0, isFalta: true });
                      setFlorModalOpen(false);
                    }}
                    className="rounded-lg bg-[#EF4444] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#F87171]"
                  >
                    Al Resto ({faltaPts})
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSendAction({ type: 'sing_flor_entrada', envidoAmount: florEnvidoAmt });
                    setFlorModalOpen(false);
                  }}
                  className="w-full rounded-lg bg-[#D4A843] px-3.5 py-2 text-xs font-bold text-[#0B2419] hover:bg-[#E4B956]"
                >
                  {florEnvidoAmt === 2
                    ? '¡Tengo Flor y la mía envidada! (3 + 2)'
                    : `¡Tengo Flor y ${florEnvidoAmt} más!`}
                </button>
              </div>

              {oppDeclaredALey && !isPie && !pendingTrucoForMe && !pendingEnvidoForMe && (
                <div className="rounded-xl border border-[#F59E0B]/40 bg-[#1B1D0F] p-3 space-y-2">
                  <div className="text-xs font-semibold text-[#FDE68A]">
                    Responder al rival que salió A Ley
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSendAction({ type: 'hide_flor_ley' });
                        setFlorModalOpen(false);
                      }}
                      className="rounded-lg border border-[#F59E0B]/60 bg-[#2D250D] px-3 py-2 text-xs font-bold text-[#FDE68A] hover:bg-[#3E3211]"
                    >
                      Más a Ley juego
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSendAction({ type: 'hide_flor_ley', envidoAmount: florEnvidoAmt });
                        setFlorModalOpen(false);
                      }}
                      className="rounded-lg bg-[#10B981] px-3 py-2 text-xs font-bold text-[#052318] hover:bg-[#34D399]"
                    >
                      Más a Ley juego y Envido (+{florEnvidoAmt})
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE MATCH TEAM PICKER MODAL WHEN ENTERING DIRECTLY BY INVITE LINK */}
      {state.phase !== 'LOBBY' && !isSeated && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#D4A843]/50 bg-[#102B1D] p-5 text-[#F7F4EC] shadow-2xl space-y-4">
            <div className="border-b border-white/10 pb-3">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#F5C542]">
                Elige tu Equipo — Mesa {state.roomCode}
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-[#CBD8D1]">
                Ingresaste directo a la mesa ({state.mode}). Selecciona en qué equipo quieres jugar:
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {([0, 1] as const).map((teamNum) => {
                const teamSeats = state.seats.filter((s) => s.team === teamNum);
                const hasAvailableSlot = teamSeats.some((s) => !s.id || s.isBot);
                const isTeamA = teamNum === 0;
                return (
                  <div
                    key={teamNum}
                    className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 ${
                      isTeamA
                        ? 'border-[#10B981]/45 bg-[#0B251A]'
                        : 'border-[#F59E0B]/45 bg-[#1C1D0E]'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-sm font-bold ${
                            isTeamA ? 'text-[#34D399]' : 'text-[#FBBF24]'
                          }`}
                        >
                          {isTeamA ? 'Equipo A' : 'Equipo B'}
                        </span>
                        <span className="font-mono-tabular text-xs font-bold text-[#F5C542]">
                          {state.scores[teamNum]}/24 pts
                        </span>
                      </div>
                      <div className="space-y-1 text-xs text-[#D5E0D9]">
                        {teamSeats.map((s) => (
                          <div key={s.seat} className="flex items-center gap-1.5 truncate">
                            {s.isBot ? (
                              <BotAvatar personalityId={s.botPersonalityId} size="xs" />
                            ) : (
                              <User className="h-3 w-3 shrink-0 text-[#F5C542]" />
                            )}
                            <span className="truncate">
                              {s.id ? s.name : 'Libre'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!hasAvailableSlot}
                      onClick={() => onSendAction({ type: 'join_team', team: teamNum })}
                      className={`w-full rounded-lg px-3 py-2 text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                        isTeamA
                          ? 'bg-[#10B981] text-[#052318] hover:bg-[#34D399]'
                          : 'bg-[#F59E0B] text-[#1F1204] hover:bg-[#FBBF24]'
                      }`}
                    >
                      {hasAvailableSlot
                        ? isTeamA
                          ? 'Entrar al Equipo A'
                          : 'Entrar al Equipo B'
                        : 'Equipo Completo'}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end border-t border-white/10 pt-3">
              <button
                type="button"
                onClick={onLeaveTable}
                className="rounded-lg border border-white/20 px-3.5 py-2 text-xs font-semibold text-[#CBD8D1] hover:bg-white/10"
              >
                Volver al Lobby
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BOT FACE PICKER MODAL (LOBBY) */}
      {state.phase === 'LOBBY' && botPickerSeat !== null && (
        <BotPickerModal
          open
          seatLabel={`Asiento ${botPickerSeat + 1} · Equipo ${
            state.seats[botPickerSeat]?.team === 0 ? 'A' : 'B'
          }`}
          currentBotId={state.seats[botPickerSeat]?.botPersonalityId}
          usedBotIds={state.seats
            .map((s) => s.botPersonalityId)
            .filter((v): v is string => Boolean(v))}
          onSelect={(personalityId) => {
            onSendAction({
              type: 'configure_seat',
              seat: botPickerSeat,
              action: 'add_bot',
              personalityId,
            });
            setBotPickerSeat(null);
          }}
          onSelectRandom={() => {
            onSendAction({
              type: 'configure_seat',
              seat: botPickerSeat,
              action: 'add_bot',
            });
            setBotPickerSeat(null);
          }}
          onClose={() => setBotPickerSeat(null)}
        />
      )}
    </div>
  );
};
