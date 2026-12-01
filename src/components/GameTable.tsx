import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Bot,
  Brain,
  Check,
  Copy,
  Flag,
  LogOut,
  MessageSquare,
  Plus,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  calculateFaltaPoints,
  formatCardName,
  getCardSpecialTag,
  getPartnerSeat,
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
 * Renders La Vira face-up with the remainder of the deck placed on top, crossed at an angle,
 * exposing half of the Vira card so its rank and suit are clearly visible (including figures 10/11/12).
 * Placed to the right of whoever is dealing (dealerSeat), indicating Mano.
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

  return (
    <div
      className={`relative inline-block select-none shrink-0 ${className}`}
      title="La Vira a la derecha del repartidor (Mano a su derecha)"
    >
      {/* Vira card face up underneath */}
      <div className="relative shadow-lg rounded-lg overflow-visible">
        <SpanishCard card={vira} vira={vira} size={size} />
      </div>

      {/* Remainder deck on top, crossed at ~24deg shifted right to uncover rank and suit */}
      <div
        className="pointer-events-none absolute inset-0 z-20"
        style={{
          transform:
            size === 'xs'
              ? 'rotate(24deg) translate(16px, -3px)'
              : 'rotate(24deg) translate(22px, -5px)',
        }}
      >
        <SpanishCard faceDown size={size} className="shadow-2xl ring-1 ring-black/40" />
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
  const [copiedCode, setCopiedCode] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [envidoModalOpen, setEnvidoModalOpen] = useState(false);
  const [envidoModalAmt, setEnvidoModalAmt] = useState(2);
  const [raiseCustomEnvidoOpen, setRaiseCustomEnvidoOpen] = useState(false);
  const [raiseCustomEnvidoAmt, setRaiseCustomEnvidoAmt] = useState(4);

  // Locate viewer's seat
  const mySeatIdx = Math.max(
    0,
    state.seats.findIndex((s) => s.id === user.id)
  );
  const mySeat = state.seats[mySeatIdx];
  const myTeam = mySeat?.team ?? 0;
  const is2v2 = state.mode === '2v2';
  const partnerIdx = getPartnerSeat(mySeatIdx, state.seats.length);

  // Relative seating for table layout
  const topSeatIdx = is2v2 ? (mySeatIdx + 2) % 4 : (mySeatIdx + 1) % 2;
  const leftSeatIdx = is2v2 ? (mySeatIdx + 1) % 4 : null;
  const rightSeatIdx = is2v2 ? (mySeatIdx + 3) % 4 : null;

  useEffect(() => {
    setSelectedCardId(null);
    setEnvidoModalOpen(false);
    setRaiseCustomEnvidoOpen(false);
  }, [state.handNumber, state.pendingEnvido?.currentStake, state.turnSeat, state.bazaIndex]);


  const copyRoomCode = () => {
    const inviteUrl = `${window.location.origin}/trukings/?room=${state.roomCode}`;
    navigator.clipboard?.writeText(inviteUrl).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const getSeatBubble = (seatNum: number) => {
    const now = Date.now();
    const list = state.bubbles.filter((b) => b.seat === seatNum && now - b.timestamp < 3500);
    return list[list.length - 1] || null;
  };

  const getRoleTag = (seatNum: number) => {
    const tags: string[] = [];
    if (state.manoSeat === seatNum) tags.push('Mano');
    if (state.dealerSeat === seatNum) tags.push('Repartidor');
    if (is2v2 && partnerIdx === seatNum) tags.push('Compañero');
    return tags.join(' · ');
  };

  const isMyTurn = state.phase === 'PLAYING' && state.turnSeat === mySeatIdx && !mySeat?.folded;
  const mustSingFlorLey =
    isMyTurn && state.bazaIndex === 1 && mySeat?.florState === 'hidden_for_ley';

  const canCallEnvidoBase =
    state.phase === 'PLAYING' &&
    !state.envidoResolved &&
    !state.pendingEnvido &&
    !state.pendingFlor &&
    state.bazaIndex === 0 &&
    mySeat?.playedCards.length === 0 &&
    mySeat?.florState !== 'hidden_for_ley' &&
    (isMyTurn ||
      (state.pendingTruco !== null && state.pendingTruco.awaitingTeam === myTeam));

  const canSingFlorEntrada =
    state.phase === 'PLAYING' &&
    state.bazaIndex === 0 &&
    mySeat?.playedCards.length === 0 &&
    mySeat?.hasFlor &&
    mySeat?.florState === 'available' &&
    (isMyTurn || state.pendingEnvido?.awaitingTeam === myTeam || state.pendingTruco?.awaitingTeam === myTeam);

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
          : 'Vale Juego';

  const faltaPts = calculateFaltaPoints(state.scores);

  const renderOpponentSeat = (seatIdx: number, position: 'top' | 'left' | 'right') => {

    const s = state.seats[seatIdx];
    if (!s) return null;
    const bubble = getSeatBubble(seatIdx);
    const isPartner = is2v2 && seatIdx === partnerIdx;
    const isActiveTurn = state.phase === 'PLAYING' && state.turnSeat === seatIdx;
    const roleTag = getRoleTag(seatIdx);

    return (
      <div
        className={`relative flex flex-col items-center gap-1.5 ${
          position === 'left' || position === 'right' ? 'w-32 sm:w-40' : ''
        }`}
      >
        {/* Speech Bubble */}
        {bubble && (
          <div
            className={`z-20 max-w-[200px] rounded-xl px-3 py-1.5 text-center text-xs font-semibold shadow-lg ${
              bubble.kind === 'query' || bubble.kind === 'reply'
                ? 'border border-[#38BDF8]/50 bg-[#0E2A38] text-[#E0F2FE]'
                : 'border border-[#F5C542]/60 bg-[#2B1D0A] text-[#FDE68A]'
            }`}
          >
            {bubble.text}
          </div>
        )}

        {/* Name & Turn Indicator */}
        <div
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
            isActiveTurn
              ? 'border-[#F5C542] bg-[#213E2C] text-[#F5C542]'
              : isPartner
                ? 'border-[#34D399]/35 bg-[#112D20]/90 text-[#A7F3D0]'
                : 'border-white/15 bg-[#0D2318]/90 text-[#E3ECE7]'
          }`}
        >
          {s.isBot && <Bot className="h-3.5 w-3.5 shrink-0 opacity-80" />}
          <span className="max-w-[110px] truncate font-semibold">{s.name || 'Libre'}</span>
          {!s.isBot && s.id && !s.connected && (
            <span className="text-[10px] text-amber-300">· Desconectado</span>
          )}
          {isActiveTurn && <span className="text-[10px] font-bold">· Turno</span>}
        </div>

        {roleTag && (
          <span className="text-[10px] font-medium text-[#BAC8C0]">{roleTag}</span>
        )}

        {/* Cards in hand (face-down, except partner's 1st card during DEALING_PEEK) */}
        <div className="flex items-center justify-center -space-x-3">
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
                size="sm"
                peekLabel="Vista"
              />
            ) : (
              <SpanishCard key={`${seatIdx}_${idx}`} faceDown size="xs" />
            );
          })}
        </div>
      </div>
    );
  };

  /**
   * Renders a player's persistent played-card stack directly in front of their seat.
   * Cards are NOT cleared between bazas: card 2 cascades over card 1 leaving card 1 readable underneath.
   */
  const renderPlayedStack = (seatIdx: number, compact = false) => {
    const s = state.seats[seatIdx];
    if (!s) return null;
    const isSelf = seatIdx === mySeatIdx;

    return (
      <div className="flex flex-col items-center gap-1">
        <div
          className={`relative ${compact ? 'h-[132px] w-[72px]' : 'h-[144px] w-[82px]'} flex items-start justify-center`}
        >
          {s.playedCards.length === 0 ? (
            <div className="mt-2 flex h-[84px] w-[56px] items-center justify-center rounded-lg border border-dashed border-white/15 bg-black/15 text-[10px] text-[#9FB2A7]/60">
              {s.name.split(' ')[0]}
            </div>
          ) : (
            s.playedCards.map((pc, idx) => {
              const offsetY = idx * 28;
              const offsetX = idx * 5 - (s.playedCards.length - 1) * 2.5;
              return (
                <div
                  key={`${seatIdx}_played_${idx}`}
                  style={{
                    transform: `translate(${offsetX}px, ${offsetY}px)`,
                    zIndex: 10 + idx,
                  }}
                  title={
                    pc.faceDown
                      ? isSelf
                        ? `Pasaste con ${formatCardName(pc.card, state.vira)} (vale 0)`
                        : 'Carta jugada pasando (volteada, vale 0)'
                      : formatCardName(pc.card, state.vira)
                  }
                  className="absolute top-0 transition-transform duration-200"
                >
                  <SpanishCard
                    card={pc.card}
                    vira={state.vira}
                    faceDown={Boolean(pc.faceDown)}
                    size="sm"
                    peekLabel={pc.faceDown ? 'Pasó (0)' : undefined}
                  />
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

  const pendingEnvidoForMe =
    state.pendingEnvido && state.pendingEnvido.awaitingTeam === myTeam
      ? state.pendingEnvido
      : null;

  const pendingFlorForMe =
    state.pendingFlor && state.pendingFlor.awaitingTeam === myTeam
      ? state.pendingFlor
      : null;

  const pendingTrucoForMe =
    state.pendingTruco && state.pendingTruco.awaitingTeam === myTeam
      ? state.pendingTruco
      : null;

  const partnerSeatObj = partnerIdx !== null ? state.seats[partnerIdx] : null;
  const myPlayedCardBlocked =
    !isMyTurn ||
    Boolean(state.pendingEnvido || state.pendingFlor || state.pendingTruco) ||
    mustSingFlorLey;

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-[#091F15] text-[#F7F4EC]">
      {/* Felt Table Surface Layer */}
      {!feltFailed ? (
        <img
          src={TABLE_FELT_BG}
          alt="Paño verde de mesa de Truco"
          referrerPolicy="no-referrer"
          onError={() => setFeltFailed(true)}
          className="pointer-events-none fixed inset-0 h-full w-full object-cover opacity-35"
        />
      ) : null}
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_center,rgba(18,79,50,0.45)_0%,rgba(8,25,17,0.88)_100%)]" />

      {/* Top Mobile-First HUD: Table Code, Green/Orange User-Icon Scoreboard & Quick Actions */}
      <header className="relative z-20 flex items-center justify-between gap-2 border-b border-white/10 bg-[#0A2016]/95 px-3 py-2 sm:px-4 sm:py-2.5 backdrop-blur-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={copyRoomCode}
            title="Copiar enlace de invitación"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#123022] px-2.5 py-1.5 font-mono-tabular text-xs text-[#E7EFEA] hover:bg-[#19422F] whitespace-nowrap active:scale-95 transition-transform"
          >
            <span>{copiedCode ? 'Copiado' : `Mesa ${state.roomCode}`}</span>
            {copiedCode ? <Check className="h-3 w-3 text-[#10B981]" /> : <Copy className="h-3 w-3" />}
          </button>
        </div>

        <MalasBuenasScoreboard scores={state.scores} myTeam={myTeam} />


        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-[#123022] text-[#E3ECE7] hover:bg-white/10"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setShowLog((v) => !v)}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#123022] px-3 py-2 text-xs font-medium text-[#E3ECE7] hover:bg-white/10 whitespace-nowrap"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Registro</span>
          </button>
          <button
            type="button"
            onClick={onOpenProfile}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#123022] px-3 py-2 text-xs font-medium text-[#E3ECE7] hover:bg-white/10 whitespace-nowrap"
          >
            <Brain className="h-3.5 w-3.5 text-[#F5C542]" />
            <span className="hidden md:inline">IA Compañero</span>
          </button>
          <button
            type="button"
            onClick={onOpenRules}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#123022] px-3 py-2 text-xs font-medium text-[#E3ECE7] hover:bg-white/10 whitespace-nowrap"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Reglas</span>
          </button>
          <button
            type="button"
            onClick={onLeaveTable}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/30 bg-red-950/40 px-3 py-2 text-xs font-medium text-red-200 hover:bg-red-900/50 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Salir</span>
          </button>
        </div>
      </header>

      {/* Error Toast */}
      {errorBanner && (
        <div className="relative z-30 mx-auto mt-2 rounded-lg border border-amber-400/40 bg-amber-950/90 px-4 py-2 text-xs font-semibold text-amber-100 shadow-lg">
          {errorBanner}
        </div>
      )}

      {/* LOBBY STAGING VIEW FOR MULTIPLAYER TABLES */}
      {state.phase === 'LOBBY' ? (
        <main className="relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-8">
          <div className="rounded-2xl border border-[#D4A843]/30 bg-[#102C1E]/95 p-6 shadow-2xl space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#F5C542]">
                  Sala de Espera · Código {state.roomCode}
                </h1>
                <p className="mt-1 text-sm text-[#CBD8D1]">
                  Comparte el código con tus amigos o rellena cualquier asiento libre con un Bot Adaptativo.
                </p>
              </div>
              {state.hostUserId === user.id && (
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

            <div className="grid gap-3 sm:grid-cols-2">
              {state.seats.map((s) => (
                <div
                  key={s.seat}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0B2217] p-3.5"
                >
                  <div>
                    <div className="text-xs text-[#9FB2A7]">
                      Asiento {s.seat + 1} · Equipo {s.team === 0 ? 'A' : 'B'}
                    </div>
                    <div className="mt-0.5 font-semibold text-[#F7F4EC]">
                      {s.id ? s.name : 'Asiento Libre (Esperando jugador)'}
                    </div>
                  </div>

                  {state.hostUserId === user.id && s.seat !== 0 && (
                    <div>
                      {!s.id ? (
                        <button
                          type="button"
                          onClick={() =>
                            onSendAction({
                              type: 'configure_seat',
                              seat: s.seat,
                              action: 'add_bot',
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[#1A4732] px-3 py-1.5 text-xs font-semibold text-[#F7F4EC] hover:bg-[#225B40]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Bot
                        </button>
                      ) : s.isBot ? (
                        <button
                          type="button"
                          onClick={() =>
                            onSendAction({
                              type: 'configure_seat',
                              seat: s.seat,
                              action: 'clear_seat',
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-xs text-[#CBD8D1] hover:bg-white/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Quitar
                        </button>
                      ) : null}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {state.hostUserId === user.id && (
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={state.seats.some((s) => !s.id)}
                  onClick={() => onSendAction({ type: 'start_match' })}
                  className="rounded-xl bg-[#D4A843] px-6 py-3 text-sm font-bold text-[#0B2419] hover:bg-[#E4B956] disabled:opacity-45"
                >
                  {state.seats.some((s) => !s.id)
                    ? 'Llena los asientos libres para iniciar'
                    : 'Repartir Primera Mano'}
                </button>
              </div>
            )}
          </div>
        </main>
      ) : (
        /* ACTIVE TABLE ARENA */
        <main className="relative z-10 mx-auto flex w-full max-w-[1360px] flex-1 flex-col justify-between px-3 py-1.5 sm:px-6">
          {/* Top Seat + Front Played Stack + Dealer Deck & Vira if top dealt */}
          <div className="flex flex-col items-center gap-1.5 pt-1">
            <div className="flex items-center justify-center gap-3 sm:gap-6">
              {state.dealerSeat === topSeatIdx && (
                <DealerDeckWithVira vira={state.vira} size="sm" className="order-first" />
              )}
              <div className="flex flex-col items-center gap-1">
                {renderOpponentSeat(topSeatIdx, 'top')}
                {renderPlayedStack(topSeatIdx, true)}
              </div>
            </div>
          </div>

          {/* Middle Table Zone: Left Seat (+Stack) + Center Arena Bazas + Right Seat (+Stack) */}
          <div className="my-1 flex items-center justify-between gap-2 sm:gap-5">
            {is2v2 && leftSeatIdx !== null ? (
              <div className="flex flex-col items-center gap-2">
                {state.dealerSeat === leftSeatIdx && (
                  <DealerDeckWithVira vira={state.vira} size="xs" />
                )}
                <div className="flex items-center gap-2 sm:gap-3">
                  {renderOpponentSeat(leftSeatIdx, 'left')}
                  {renderPlayedStack(leftSeatIdx, true)}
                </div>
              </div>
            ) : (
              <div className="hidden sm:block w-24" />
            )}

            {/* Center Arena: Clean Baza Tracker (No redundant text legends for Vira/Perico/Perica) */}
            <div className="flex flex-1 flex-col items-center gap-2">
              <div className="flex flex-wrap items-center justify-center gap-3 rounded-xl border border-white/10 bg-[#0C2418]/90 px-4 py-2 shadow-lg">
                <div className="flex items-center gap-3 text-xs font-mono-tabular">
                  {[0, 1, 2].map((idx) => {
                    const win = state.bazaWinners[idx];
                    const label =
                      win === undefined
                        ? idx === state.bazaIndex
                          ? 'En juego'
                          : '—'
                        : win === 'parda'
                          ? 'Parda'
                          : win === myTeam
                            ? 'Nosotros'
                            : 'Ellos';
                    return (
                      <div key={idx} className="flex items-center gap-1">
                        <span className="text-[#9FB2A7]">B{idx + 1}:</span>
                        <span
                          className={
                            win === myTeam
                              ? 'font-bold text-[#10B981]'
                              : win !== undefined && win !== 'parda'
                                ? 'font-bold text-[#F97316]'
                                : 'text-[#E3ECE7]'
                          }
                        >
                          {label}
                        </span>
                      </div>
                    );
                  })}
                  {state.trucoLevel > 0 && (
                    <span className="font-semibold text-[#F5C542]">
                      · {state.trucoLevel === 1 ? 'Truco (2)' : state.trucoLevel === 2 ? 'Retruco (3)' : state.trucoLevel === 3 ? 'Vale Nueve (9)' : 'Vale Juego'}
                    </span>
                  )}
                </div>
              </div>

              <div className="text-center text-xs text-[#CBD8D1]">
                {state.phase === 'DEALING_PEEK' ? (
                  <span>Repartiendo cartas — observa la primera carta de tu compañero</span>
                ) : (
                  <span>
                    Baza {state.bazaIndex + 1} · Turno de{' '}
                    <strong className="text-[#F5C542]">{state.seats[state.turnSeat]?.name}</strong>
                    {is2v2 && state.teamDirectives[myTeam] && (
                      <span className="ml-2 text-[#10B981]">
                        · Señal equipo: {state.teamDirectives[myTeam] === 'voy' ? '¡Voy! (A ganar)' : 'Pasando'}
                      </span>
                    )}
                  </span>
                )}
              </div>

              {/* 2v2 Dealing Peek Banner */}
              {state.phase === 'DEALING_PEEK' && mySeat?.peekedPartnerCard && (
                <div className="flex flex-wrap items-center justify-center gap-4 rounded-xl border border-[#34D399]/40 bg-[#0F3323]/95 px-4 py-2.5 shadow-lg">
                  <div className="text-xs text-[#E3ECE7]">
                    <strong className="text-[#34D399]">Carta vista del compañero ({partnerSeatObj?.name}):</strong>{' '}
                    {formatCardName(mySeat.peekedPartnerCard, state.vira)}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSendAction({ type: 'finish_peek' })}
                    className="rounded-lg bg-[#34D399] px-3.5 py-1.5 text-xs font-bold text-[#072115] hover:bg-[#4ADE80] whitespace-nowrap"
                  >
                    Comenzar Mano
                  </button>
                </div>
              )}
            </div>

            {is2v2 && rightSeatIdx !== null ? (
              <div className="flex flex-col items-center gap-2">
                <div className="flex items-center gap-2 sm:gap-3">
                  {renderPlayedStack(rightSeatIdx, true)}
                  {renderOpponentSeat(rightSeatIdx, 'right')}
                </div>
                {state.dealerSeat === rightSeatIdx && (
                  <DealerDeckWithVira vira={state.vira} size="xs" />
                )}
              </div>
            ) : (
              <div className="hidden sm:block w-24" />
            )}
          </div>

          {/* Bottom Human Zone: Your Front Played Stack + Dealer Deck & Vira if you dealt + Hand + Action Bar */}
          <div className="flex flex-col items-center gap-2 pb-1 sm:pb-2">
            <div className="flex items-center justify-center gap-3 sm:gap-6">
              {/* Your own played cards remain stacked right in front of you */}
              {renderPlayedStack(mySeatIdx, false)}
              {state.dealerSeat === mySeatIdx && (
                <DealerDeckWithVira vira={state.vira} size="sm" />
              )}
            </div>

            {/* Active Pending Decision Banners */}
            {queryForMe && (
              <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[#38BDF8]/45 bg-[#0C2736]/95 px-4 py-2.5 shadow-lg">
                <span className="text-xs font-semibold text-[#BAE6FD]">
                  {state.seats[queryForMe.fromSeat]?.name} pregunta: "{queryForMe.questionText}"
                </span>
                {queryForMe.type === 'juego'
                  ? (['Tengo juego / Vente', 'Tengo algo', 'No tengo nada'] as JuegoQueryAnswer[]).map(
                      (ans) => (
                        <button
                          key={ans}
                          type="button"
                          onClick={() => onSendAction({ type: 'answer_query', answer: ans })}
                          className="rounded-lg bg-[#0284C7] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0EA5E9] whitespace-nowrap"
                        >
                          {ans}
                        </button>
                      )
                    )
                  : (['Envido Alto', 'Envido Medio', 'Envido Bajo', 'Nada / No ligo'] as EnvidoQueryAnswer[]).map(
                      (ans) => (
                        <button
                          key={ans}
                          type="button"
                          onClick={() => onSendAction({ type: 'answer_query', answer: ans })}
                          className="rounded-lg bg-[#0284C7] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0EA5E9] whitespace-nowrap"
                        >
                          {ans}
                        </button>
                      )
                    )}
              </div>
            )}

            {pendingFlorForMe && (
              <div className="flex flex-wrap items-center justify-center gap-2.5 rounded-xl border border-[#D4A843]/60 bg-[#271C0B]/95 px-4 py-3 shadow-xl">
                <span className="text-xs font-semibold text-[#FDE68A]">
                  {state.seats[pendingFlorForMe.calledBySeat]?.name} cantó{' '}
                  {pendingFlorForMe.level === 1
                    ? 'Flor (3 pts)'
                    : pendingFlorForMe.level === 2
                      ? 'Contraflor (6 pts)'
                      : `Contraflor al Resto (${faltaPts} pts)`}
                </span>
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'accept_flor' })}
                  className="rounded-lg bg-[#10B981] px-3.5 py-2 text-xs font-bold text-[#052318] hover:bg-[#34D399] whitespace-nowrap"
                >
                  Aceptar
                </button>
                {mySeat?.hasFlor && pendingFlorForMe.level < 2 && (
                  <button
                    type="button"
                    onClick={() => onSendAction({ type: 'raise_flor', level: 2 })}
                    className="rounded-lg bg-[#D4A843] px-3.5 py-2 text-xs font-bold text-[#0B2419] hover:bg-[#E4B956] whitespace-nowrap"
                  >
                    Contraflor (6)
                  </button>
                )}
                {mySeat?.hasFlor && pendingFlorForMe.level < 3 && (
                  <button
                    type="button"
                    onClick={() => onSendAction({ type: 'raise_flor', level: 3 })}
                    className="rounded-lg bg-[#EF4444] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#F87171] whitespace-nowrap"
                  >
                    Contraflor al Resto ({faltaPts})
                  </button>
                )}
              </div>
            )}

            {pendingEnvidoForMe && (
              <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[#D4A843]/60 bg-[#23190B]/95 px-4 py-3 shadow-xl">
                <span className="text-xs font-semibold text-[#FDE68A]">
                  Envido en disputa ({pendingEnvidoForMe.currentStake} pts · rechazo: {pendingEnvidoForMe.declineStake})
                </span>
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'accept_envido' })}
                  className="rounded-lg bg-[#10B981] px-3.5 py-2 text-xs font-bold text-[#052318] hover:bg-[#34D399] whitespace-nowrap"
                >
                  Quiero
                </button>
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'decline_envido' })}
                  className="rounded-lg border border-white/20 bg-[#1B2B23] px-3.5 py-2 text-xs font-semibold text-[#E3ECE7] hover:bg-white/10 whitespace-nowrap"
                >
                  {mySeat?.hasFlor ? 'No quiero (Guardar A Ley)' : 'No quiero'}
                </button>
                {is2v2 && mySeat?.hasFlor && pendingEnvidoForMe.deferredToPartnerBySeat !== mySeatIdx && (
                  <button
                    type="button"
                    onClick={() => onSendAction({ type: 'defer_envido_to_partner' })}
                    className="rounded-lg border border-[#34D399]/40 bg-[#113525] px-3.5 py-2 text-xs font-semibold text-[#A7F3D0] hover:bg-[#164430] whitespace-nowrap"
                  >
                    Dejar al compañero (Guardar Ley)
                  </button>
                )}
                {!pendingEnvidoForMe.isFalta && (
                  <>
                    <button
                      type="button"
                      onClick={() => onSendAction({ type: 'raise_envido', addAmount: 2 })}
                      className="rounded-lg bg-[#D4A843] px-3 py-2 text-xs font-bold text-[#0B2419] hover:bg-[#E4B956] whitespace-nowrap"
                    >
                      +2 más
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendAction({ type: 'raise_envido', addAmount: 4 })}
                      className="rounded-lg bg-[#D4A843] px-3 py-2 text-xs font-bold text-[#0B2419] hover:bg-[#E4B956] whitespace-nowrap"
                    >
                      +4 más
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSendAction({ type: 'raise_envido', addAmount: 0, isFalta: true })
                      }
                      className="rounded-lg bg-[#EF4444] px-3 py-2 text-xs font-bold text-white hover:bg-[#F87171] whitespace-nowrap"
                    >
                      Falta Envido ({faltaPts})
                    </button>
                  </>
                )}
                {canSingFlorEntrada && (
                  <button
                    type="button"
                    onClick={() => onSendAction({ type: 'sing_flor_entrada' })}
                    className="rounded-lg bg-[#F59E0B] px-3.5 py-2 text-xs font-bold text-[#1F1204] hover:bg-[#FBBF24] whitespace-nowrap"
                  >
                    ¡Flor! (Anular Envido)
                  </button>
                )}
              </div>
            )}

            {pendingTrucoForMe && (
              <div className="flex flex-wrap items-center justify-center gap-2.5 rounded-xl border border-[#D4A843]/60 bg-[#23190B]/95 px-4 py-3 shadow-xl">
                <span className="text-xs font-semibold text-[#FDE68A]">
                  {state.seats[pendingTrucoForMe.calledBySeat]?.name} canta{' '}
                  {pendingTrucoForMe.level === 1
                    ? 'Truco'
                    : pendingTrucoForMe.level === 2
                      ? 'Retruco'
                      : pendingTrucoForMe.level === 3
                        ? 'Vale Nueve'
                        : 'Vale Juego'}{' '}
                  ({pendingTrucoForMe.acceptStake} pts)
                </span>
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'accept_truco' })}
                  className="rounded-lg bg-[#10B981] px-4 py-2 text-xs font-bold text-[#052318] hover:bg-[#34D399] whitespace-nowrap"
                >
                  Quiero
                </button>
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'decline_truco' })}
                  className="rounded-lg border border-white/20 bg-[#1B2B23] px-4 py-2 text-xs font-semibold text-[#E3ECE7] hover:bg-white/10 whitespace-nowrap"
                >
                  No quiero
                </button>
                {pendingTrucoForMe.level < 4 && (
                  <button
                    type="button"
                    onClick={() => onSendAction({ type: 'raise_truco' })}
                    className="rounded-lg bg-[#D4A843] px-4 py-2 text-xs font-bold text-[#0B2419] hover:bg-[#E4B956] whitespace-nowrap"
                  >
                    Subir a{' '}
                    {pendingTrucoForMe.level === 1
                      ? 'Retruco'
                      : pendingTrucoForMe.level === 2
                        ? 'Vale Nueve'
                        : 'Vale Juego'}
                  </button>
                )}
                {canCallEnvidoBase && (
                  <button
                    type="button"
                    onClick={() => onSendAction({ type: 'call_envido', amount: 2 })}
                    className="rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#3B82F6] whitespace-nowrap"
                  >
                    Envido primero
                  </button>
                )}
              </div>
            )}

            {/* Mandatory Flor A Ley Alert in Baza 2 */}
            {mustSingFlorLey && (
              <div className="flex flex-wrap items-center justify-center gap-3 rounded-xl border border-[#F5C542] bg-[#2D2009]/95 px-4 py-2.5 shadow-lg">
                <span className="text-xs font-semibold text-[#FDE68A]">
                  Guardaste tu Flor en primera baza: debes cantarla ahora antes de tirar tu segunda carta.
                </span>
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'sing_flor_ley' })}
                  className="rounded-lg bg-[#F5C542] px-4 py-2 text-xs font-bold text-[#0B2419] hover:bg-[#FDE047] whitespace-nowrap"
                >
                  Cantar Flor (A Ley)
                </button>
              </div>
            )}

            {/* Custom Envido Popover with Slider */}
            {customEnvidoOpen && canCallEnvidoBase && (
              <div className="flex flex-col gap-3 rounded-2xl border border-[#D4A843]/50 bg-[#102E20]/95 p-4 shadow-2xl max-w-md w-full mx-4">
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-semibold text-[#F5C542]">
                    Apuesta de Envido: <strong className="font-mono-tabular text-white text-base">{customEnvidoAmt} pts</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setCustomEnvidoOpen(false)}
                    className="text-xs text-[#CBD8D1] hover:text-white"
                  >
                    ✕
                  </button>
                </div>

                <div className="space-y-1.5">
                  <input
                    type="range"
                    min={2}
                    max={Math.max(4, faltaPts)}
                    value={customEnvidoAmt}
                    onChange={(e) => setCustomEnvidoAmt(Number(e.target.value))}
                    className="w-full accent-[#D4A843] cursor-pointer"
                  />
                  <div className="flex justify-between text-[11px] text-[#9FB2A7]">
                    <span>2 (Estándar)</span>
                    <span>Falta Envido ({faltaPts})</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {[2, 3, 4, 6, 8, 10].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCustomEnvidoAmt(amt)}
                      className={`rounded-lg px-2.5 py-1 font-mono-tabular text-xs font-semibold ${
                        customEnvidoAmt === amt
                          ? 'bg-[#D4A843] text-[#0B2419]'
                          : 'bg-[#1A4732] text-[#F7F4EC] hover:bg-[#225B40]'
                      }`}
                    >
                      {amt}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setCustomEnvidoAmt(faltaPts)}
                    className="rounded-lg bg-[#7F1D1D] px-2.5 py-1 text-xs font-semibold text-[#FEE2E2] hover:bg-[#991B1B]"
                  >
                    Falta ({faltaPts})
                  </button>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setCustomEnvidoOpen(false)}
                    className="rounded-lg border border-white/20 px-3.5 py-1.5 text-xs text-[#CBD8D1] hover:bg-white/10"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSendAction({ type: 'call_envido', amount: customEnvidoAmt, isFalta: customEnvidoAmt >= faltaPts });
                      setCustomEnvidoOpen(false);
                    }}
                    className="rounded-lg bg-[#D4A843] px-4 py-1.5 text-xs font-bold text-[#0B2419] hover:bg-[#E4B956]"
                  >
                    Cantar Envido ({customEnvidoAmt})
                  </button>
                </div>
              </div>
            )}

            {/* Player Hand + Primary Action Strip */}
            {(() => {
              const myBubble = getSeatBubble(mySeatIdx);
              return myBubble ? (
                <div
                  className={`z-20 max-w-[240px] rounded-xl px-3.5 py-2 text-center text-xs font-bold shadow-xl animate-bounce ${
                    myBubble.kind === 'query' || myBubble.kind === 'reply'
                      ? 'border border-[#38BDF8]/60 bg-[#0E2A38] text-[#E0F2FE]'
                      : 'border border-[#F5C542] bg-[#2B1D0A] text-[#FDE68A]'
                  }`}
                >
                  {myBubble.text}
                </div>
              ) : null;
            })()}
            <div className="flex w-full max-w-4xl flex-col items-center gap-3 md:flex-row md:items-end md:justify-between rounded-2xl border border-white/10 bg-[#0B2117]/90 px-4 py-3 backdrop-blur-xs">
              {/* Left: Player Info & Hand Cards */}
              <div className="flex flex-col items-center gap-2 md:items-start">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`font-semibold ${
                      isMyTurn ? 'text-[#F5C542]' : 'text-[#E3ECE7]'
                    }`}
                  >
                    {mySeat?.name} {isMyTurn ? '· Tu turno' : ''}
                  </span>
                  {getRoleTag(mySeatIdx) && (
                    <span className="text-[#9FB2A7]">· {getRoleTag(mySeatIdx)}</span>
                  )}
                  {mySeat && (
                    <span className="font-mono-tabular text-[#A7F3D0]">
                      · Envido: {mySeat.envidoPoints} pts
                    </span>
                  )}
                  {mySeat?.hasFlor && (
                    <span className="font-semibold text-[#F5C542]">
                      · Flor ({mySeat.florPoints} pts)
                      {mySeat.florState === 'hidden_for_ley' ? ' [Guardada A Ley]' : ''}
                    </span>
                  )}
                  {is2v2 && mySeat?.peekedPartnerCard && (
                    <span className="text-[#CBD8D1]">
                      · 1.ª del compañero: {formatCardName(mySeat.peekedPartnerCard, state.vira)}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-center gap-2.5 sm:gap-3.5">
                  {mySeat?.hand.map((card) => (
                    <SpanishCard
                      key={card.id}
                      card={card}
                      vira={state.vira}
                      size="lg"
                      clickable={!myPlayedCardBlocked}
                      disabled={myPlayedCardBlocked}
                      peekLabel={passMode && !myPlayedCardBlocked ? 'Voltear (0)' : undefined}
                      onClick={() => {
                        onSendAction({
                          type: 'play_card',
                          cardId: card.id,
                          faceDown: passMode,
                        });
                        setPassMode(false);
                      }}
                    />
                  ))}
                  {mySeat?.hand.length === 0 && (
                    <span className="py-6 text-xs text-[#9FB2A7]">Sin cartas en mano</span>
                  )}
                </div>
              </div>

              {/* Right: Cantos, Pasando Toggle & 2v2 Directives/Consultas */}
              <div className="flex flex-wrap items-center justify-center gap-2 md:max-w-[420px] md:justify-end">
                {!myPlayedCardBlocked && mySeat?.hand.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPassMode((v) => !v)}
                    className={`rounded-lg border px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      passMode
                        ? 'border-[#F5C542] bg-[#2D2009] text-[#FDE68A]'
                        : 'border-white/20 bg-[#123022] text-[#E3ECE7] hover:bg-white/10'
                    }`}
                  >
                    {passMode ? 'Modo: Pasando (0) — Elige carta' : 'Pasar (Voltear carta)'}
                  </button>
                )}
                {canCallTruco && (
                  <button
                    type="button"
                    onClick={() => onSendAction({ type: 'call_truco' })}
                    className="rounded-lg bg-[#D4A843] px-3.5 py-2.5 text-xs font-bold text-[#0B2419] hover:bg-[#E4B956] whitespace-nowrap"
                  >
                    {nextTrucoLabel}
                  </button>
                )}

                {canCallEnvidoBase && !pendingTrucoForMe && (
                  <>
                    <button
                      type="button"
                      onClick={() => onSendAction({ type: 'call_envido', amount: 2 })}
                      className="rounded-lg bg-[#1A4732] px-3.5 py-2.5 text-xs font-semibold text-[#F7F4EC] hover:bg-[#225B40] whitespace-nowrap"
                    >
                      Envido (2)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustomEnvidoOpen((v) => !v)}
                      className="rounded-lg border border-[#D4A843]/40 bg-[#123022] px-3 py-2.5 text-xs font-semibold text-[#F5C542] hover:bg-[#19422F] whitespace-nowrap"
                    >
                      Envido X
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSendAction({ type: 'call_envido', amount: faltaPts, isFalta: true })
                      }
                      className="rounded-lg bg-[#7F1D1D] px-3 py-2.5 text-xs font-semibold text-[#FEE2E2] hover:bg-[#991B1B] whitespace-nowrap"
                    >
                      Falta ({faltaPts})
                    </button>
                  </>
                )}

                {canSingFlorEntrada && !pendingEnvidoForMe && (
                  <>
                    <button
                      type="button"
                      onClick={() => onSendAction({ type: 'sing_flor_entrada' })}
                      className="rounded-lg bg-[#F59E0B] px-3.5 py-2.5 text-xs font-bold text-[#1F1204] hover:bg-[#FBBF24] whitespace-nowrap"
                    >
                      Cantar Flor (3)
                    </button>
                    {mySeat?.florState === 'available' && (
                      <button
                        type="button"
                        onClick={() => onSendAction({ type: 'hide_flor_ley' })}
                        className="rounded-lg border border-[#F59E0B]/40 bg-[#1D2412] px-3 py-2.5 text-xs font-semibold text-[#FDE68A] hover:bg-[#2A341A] whitespace-nowrap"
                      >
                        Salir a Ley
                      </button>
                    )}
                  </>
                )}

                {/* 2v2 Table Directives & Queries */}
                {is2v2 && state.phase === 'PLAYING' && !mySeat?.folded && (
                  <>
                    <button
                      type="button"
                      onClick={() => onSendAction({ type: 'send_directive', directive: 'voy' })}
                      className={`rounded-lg border px-3 py-2.5 text-xs font-semibold whitespace-nowrap ${
                        state.teamDirectives[myTeam] === 'voy'
                          ? 'border-[#34D399] bg-[#134E36] text-[#A7F3D0]'
                          : 'border-[#34D399]/40 bg-[#0F3323] text-[#A7F3D0] hover:bg-[#14432E]'
                      }`}
                    >
                      ¡Voy! (Gana)
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendAction({ type: 'send_directive', directive: 'pasa' })}
                      className={`rounded-lg border px-3 py-2.5 text-xs font-semibold whitespace-nowrap ${
                        state.teamDirectives[myTeam] === 'pasa'
                          ? 'border-[#F5C542] bg-[#362609] text-[#FDE68A]'
                          : 'border-white/20 bg-[#123022] text-[#E3ECE7] hover:bg-white/10'
                      }`}
                    >
                      Que pase
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendAction({ type: 'ask_query', queryType: 'juego' })}
                      className="rounded-lg border border-[#38BDF8]/35 bg-[#0E2A38] px-3 py-2.5 text-xs font-semibold text-[#BAE6FD] hover:bg-[#13384B] whitespace-nowrap"
                    >
                      Consultar Juego
                    </button>
                    {!state.envidoResolved && state.bazaIndex === 0 && (
                      <button
                        type="button"
                        onClick={() => onSendAction({ type: 'ask_query', queryType: 'envido' })}
                        className="rounded-lg border border-[#38BDF8]/35 bg-[#0E2A38] px-3 py-2.5 text-xs font-semibold text-[#BAE6FD] hover:bg-[#13384B] whitespace-nowrap"
                      >
                        Consultar Envido
                      </button>
                    )}
                  </>
                )}

                {state.phase === 'PLAYING' &&
                  !mySeat?.folded &&
                  !state.pendingEnvido &&
                  !state.pendingFlor &&
                  !state.pendingTruco && (
                    <button
                      type="button"
                      onClick={() => onSendAction({ type: 'fold_mazo' })}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-transparent px-3 py-2.5 text-xs font-medium text-[#CBD8D1] hover:bg-white/10 whitespace-nowrap"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      <span>Al Mazo</span>
                    </button>
                  )}
              </div>
            </div>
          </div>
        </main>
      )}

      {/* Optional Slide-out Hand Log */}
      {showLog && (
        <aside className="fixed right-4 top-16 z-30 w-72 rounded-xl border border-white/15 bg-[#0C2217]/95 p-4 shadow-2xl">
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
          <div className="mt-2 max-h-64 space-y-1.5 overflow-y-auto text-xs text-[#CBD8D1]">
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
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-[#D4A843]/40 bg-[#102B1D] p-6 text-[#F7F4EC] shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#F5C542]">
                  {state.phase === 'MATCH_END'
                    ? state.matchWinnerTeam === myTeam
                      ? '¡Victoria en la Partida (24 pts)!'
                      : 'Partida Finalizada'
                    : `Mano #${state.handNumber} — ${state.handSummary.reason}`}
                </h2>
                <p className="mt-1 text-sm text-[#CBD8D1]">
                  Marcador: Nosotros {state.scores[myTeam]} · Ellos{' '}
                  {state.scores[myTeam === 0 ? 1 : 0]} (a 24 pts)
                </p>
              </div>
            </div>

            {/* Points Breakdown */}
            <div className="space-y-1.5 rounded-xl bg-[#0B2016] p-4 text-sm">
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

            {/* Revealed Hands */}
            <div className="grid gap-3 sm:grid-cols-2">
              {state.handSummary.revealedHands.map((rh) => (
                <div
                  key={rh.seat}
                  className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#0D251A] p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#F7F4EC]">
                      {rh.name} ({rh.team === myTeam ? 'Nosotros' : 'Ellos'})
                    </span>
                    <span className="font-mono-tabular text-[#A7F3D0]">
                      Envido: {rh.envidoPoints}
                      {rh.hasFlor ? ' · Flor' : ''}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    {rh.cards.map((c) => (
                      <SpanishCard key={c.id} card={c} vira={state.vira} size="sm" />
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={onLeaveTable}
                className="rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold text-[#E3ECE7] hover:bg-white/10"
              >
                Volver al Lobby
              </button>
              {state.phase === 'MATCH_END' ? (
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'rematch' })}
                  className="rounded-lg bg-[#D4A843] px-5 py-2.5 text-sm font-bold text-[#0B2419] hover:bg-[#E4B956]"
                >
                  Jugar Revancha
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onSendAction({ type: 'next_hand' })}
                  className="rounded-lg bg-[#D4A843] px-5 py-2.5 text-sm font-bold text-[#0B2419] hover:bg-[#E4B956]"
                >
                  Siguiente Mano
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
