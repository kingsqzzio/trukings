import React, { useState } from 'react';
import { ArrowRight, Bot, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import type { GameMode, KingsUser, PartnerProfile, RoomSummary } from '../shared/trucoTypes';
import { type ActiveRoomInfo, setLocalPlayerName } from '../utils/apiClient';
import { SpanishCard } from './SpanishCard';

interface LobbyViewProps {
  user: KingsUser;
  profile: PartnerProfile | null;
  rooms: RoomSummary[];
  activeRoom?: ActiveRoomInfo | null;
  loadingRooms: boolean;
  onRefreshRooms: () => void;
  onCreateRoom: (mode: GameMode, fillWithBots: boolean, autoStart: boolean) => void;
  onJoinRoom: (roomIdOrCode: string) => void;
  onOpenRules: () => void;
  onOpenProfile: () => void;
}


export const LobbyView: React.FC<LobbyViewProps> = ({
  user,
  profile,
  rooms,
  activeRoom,
  loadingRooms,
  onRefreshRooms,
  onCreateRoom,
  onJoinRoom,
  onOpenRules,
  onOpenProfile,
}) => {
  const [selectedMode, setSelectedMode] = useState<GameMode>('2v2');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [displayName, setDisplayName] = useState(user.name);


  const handleNameBlur = () => {
    if (displayName.trim()) {
      setLocalPlayerName(displayName.trim());
    }
  };

  return (
    <div className="min-h-screen bg-[#0B2419] text-[#F7F4EC]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="mx-auto flex max-w-[1280px] items-center justify-between gap-8 border-b border-white/10 px-6 py-4">
        <a
          href="/trukings/"
          className="font-display text-2xl font-bold tracking-tight text-[#F5C542] whitespace-nowrap shrink-0"
        >
          TruKings
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#D5E0D9]">
          <button
            type="button"
            onClick={() => onCreateRoom('2v2', true, true)}
            className="hover:text-[#F5C542] transition-colors whitespace-nowrap shrink-0"
          >
            Mesa 2v2
          </button>
          <button
            type="button"
            onClick={() => onCreateRoom('1v1', true, true)}
            className="hover:text-[#F5C542] transition-colors whitespace-nowrap shrink-0"
          >
            Duelo 1v1
          </button>
          <button
            type="button"
            onClick={onOpenRules}
            className="hover:text-[#F5C542] transition-colors whitespace-nowrap shrink-0"
          >
            Reglamento
          </button>
          <button
            type="button"
            onClick={onOpenProfile}
            className="hover:text-[#F5C542] transition-colors whitespace-nowrap shrink-0"
          >
            IA Compañero
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => onCreateRoom('2v2', true, true)}
            className="rounded-lg bg-[#D4A843] px-4 py-2.5 text-sm font-semibold text-[#0B2419] transition-colors hover:bg-[#E4B956] whitespace-nowrap shrink-0"
          >
            Jugar Ahora
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-6 py-10 space-y-8">
        {/* Active In-Progress Room Card (Preserved until 24 points) */}
        {activeRoom && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#D4A843]/60 bg-[linear-gradient(135deg,#133E2A_0%,#0C251A_100%)] p-5 shadow-2xl">
            <div className="flex items-center gap-3.5">
              <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#D4A843]/20 border border-[#D4A843]/40">
                <Users className="h-5 w-5 text-[#D4A843]" />
                <span className="absolute -top-1 -right-1 flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-[#10B981]"></span>
                </span>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display font-bold text-base text-[#F5C542]">
                    Partida en curso · Mesa {activeRoom.roomCode}
                  </span>
                  <span className="rounded bg-[#0B2419] px-2 py-0.5 font-mono-tabular text-xs font-semibold text-[#A7F3D0]">
                    Equipo {activeRoom.myTeam === 0 ? 'A' : 'B'} (Asiento {activeRoom.mySeat + 1})
                  </span>
                </div>
                <div className="text-xs text-[#CBD8D1] mt-0.5">
                  Tu puesto está reservado hasta los 24 pts · Marcador: {activeRoom.scores[0]} - {activeRoom.scores[1]}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onJoinRoom(activeRoom.roomCode)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#D4A843] px-5 py-2.5 text-sm font-bold text-[#0B2419] hover:bg-[#E4B956] active:scale-95 transition-all shadow-lg whitespace-nowrap"
            >
              <span>Reincorporarme a mi puesto</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          {/* Left Primary Zone: Match Setup */}
          <section className="lg:col-span-7 space-y-8">

            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#BAC8C0]">
                <span>Truco Venezolano</span>
                <span aria-hidden="true">·</span>
                <span>La Vira, Perico y Perica</span>
                <span aria-hidden="true">·</span>
                <span>24 Puntos (Malas y Buenas)</span>
              </div>

              <h1 className="font-display text-4xl font-bold tracking-tight text-[#F7F4EC] sm:text-5xl text-balance">
                Mesa oficial de Truco Venezolano online y contra IA adaptativa
              </h1>

              <p className="max-w-2xl text-base leading-relaxed text-[#CBD8D1]">
                Juega duelos 1 vs 1 o mesas cruzadas 2 vs 2 con carta vista del compañero, Envido abierto personalizado, Flor a Ley, consultas en mesa y bots que aprenden tu estilo.
              </p>
            </div>

            {/* Interactive Mode Selector */}
            <div className="rounded-2xl border border-[#D4A843]/25 bg-[#102E20] p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#F7F4EC]">
                    Configurar Partida
                  </h2>
                  <p className="text-xs text-[#BAC8C0]">
                    Conectado como {displayName} · Acceso completo habilitado
                  </p>
                </div>

                <div className="flex items-center gap-1 rounded-lg bg-[#0B2016] p-1">
                  <button
                    type="button"
                    onClick={() => setSelectedMode('2v2')}
                    className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      selectedMode === '2v2'
                        ? 'bg-[#D4A843] text-[#0B2419]'
                        : 'text-[#CBD8D1] hover:text-white'
                    }`}
                  >
                    2 vs 2 (4 Jugadores)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedMode('1v1')}
                    className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      selectedMode === '1v1'
                        ? 'bg-[#D4A843] text-[#0B2419]'
                        : 'text-[#CBD8D1] hover:text-white'
                    }`}
                  >
                    1 vs 1 (2 Jugadores)
                  </button>
                </div>
              </div>

              {/* Player Alias input when in local preview */}
              {user.email.endsWith('@local.preview') && (
                <div className="flex flex-wrap items-center gap-3">
                  <label htmlFor="player-alias" className="text-xs font-medium text-[#BAC8C0]">
                    Nombre en mesa:
                  </label>
                  <input
                    id="player-alias"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    onBlur={handleNameBlur}
                    maxLength={22}
                    className="rounded-lg border border-white/15 bg-[#0B2016] px-3 py-1.5 text-sm text-[#F7F4EC] focus:border-[#D4A843] focus:outline-none"
                  />
                </div>
              )}

              {/* Showcase cards preview for chosen mode */}
              <div className="flex flex-wrap items-center justify-between gap-6 rounded-xl bg-[#0C2419] p-4">
                <div className="flex items-center gap-3">
                  <SpanishCard
                    card={{ id: '11_espadas', suit: 'espadas', rank: 11 }}
                    vira={{ id: '4_espadas', suit: 'espadas', rank: 4 }}
                    size="sm"
                  />
                  <SpanishCard
                    card={{ id: '10_espadas', suit: 'espadas', rank: 10 }}
                    vira={{ id: '4_espadas', suit: 'espadas', rank: 4 }}
                    size="sm"
                  />
                  <SpanishCard
                    card={{ id: '1_espadas', suit: 'espadas', rank: 1 }}
                    vira={{ id: '4_espadas', suit: 'espadas', rank: 4 }}
                    size="sm"
                  />
                </div>
                <div className="text-xs leading-relaxed text-[#CBD8D1] max-w-xs">
                  {selectedMode === '2v2' ? (
                    <>
                      <strong className="text-[#F5C542]">Mesa Cruzada 2 vs 2:</strong> Incluye primera carta vista del compañero al repartir, consultas de Juego/Envido en mesa y compañero bot adaptativo.
                    </>
                  ) : (
                    <>
                      <strong className="text-[#F5C542]">Duelo 1 vs 1:</strong> Mano a mano directo con La Vira, Envido personalizado, Flor a Ley y lectura táctica rápida.
                    </>
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => onCreateRoom(selectedMode, true, true)}
                  className="flex items-center justify-center gap-2.5 rounded-xl bg-[#D4A843] px-5 py-3.5 text-sm font-bold text-[#0B2419] transition-colors hover:bg-[#E4B956] whitespace-nowrap"
                >
                  <Bot className="h-4 w-4 shrink-0" />
                  <span>Partida Rápida vs Bots</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => onCreateRoom(selectedMode, false, false)}
                  className="flex items-center justify-center gap-2.5 rounded-xl border border-[#D4A843]/45 bg-[#143727] px-5 py-3.5 text-sm font-semibold text-[#F7F4EC] transition-colors hover:bg-[#194430] whitespace-nowrap"
                >
                  <Users className="h-4 w-4 shrink-0 text-[#F5C542]" />
                  <span>Crear Mesa Multijugador</span>
                </button>
              </div>
            </div>
          </section>

          {/* Right Column: Open Rooms + Join Code + Adaptive AI Card */}
          <aside className="lg:col-span-5 space-y-6">
            {/* Join by code + Open Tables */}
            <div className="rounded-2xl border border-white/10 bg-[#102E20] p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-[#F7F4EC]">
                  Mesas Abiertas Online
                </h2>
                <button
                  type="button"
                  onClick={onRefreshRooms}
                  aria-label="Actualizar mesas"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-[#D5E0D9] hover:bg-white/10 whitespace-nowrap"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                  <span>Actualizar</span>
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (roomCodeInput.trim()) onJoinRoom(roomCodeInput.trim().toUpperCase());
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                  placeholder="Código de mesa (ej. K7M2P)"
                  maxLength={10}
                  className="flex-1 rounded-lg border border-white/15 bg-[#0B2016] px-3.5 py-2.5 font-mono-tabular text-sm text-[#F7F4EC] placeholder:text-[#7E9488] focus:border-[#D4A843] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!roomCodeInput.trim()}
                  className="rounded-lg bg-[#1A4732] px-4 py-2.5 text-sm font-semibold text-[#F7F4EC] transition-colors hover:bg-[#225B40] disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  Entrar
                </button>
              </form>

              <div className="divide-y divide-white/10">
                {rooms.length === 0 ? (
                  <div className="py-6 text-center text-sm text-[#9FB2A7]">
                    No hay mesas públicas esperando jugadores. Crea una mesa multijugador para invitar amigos o rellenar con bots.
                  </div>
                ) : (
                  rooms.map((r) => (
                    <div
                      key={r.roomId}
                      className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#F7F4EC]">
                          <span className="font-mono-tabular text-[#F5C542]">{r.roomCode}</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{r.hostName}</span>
                        </div>
                        <div className="text-xs text-[#A8BBB0]">
                          {r.mode} · {r.humanCount} humanos / {r.botCount} bots · {r.maxSeats} asientos
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onJoinRoom(r.roomId)}
                        className="rounded-lg bg-[#D4A843] px-3.5 py-2 text-xs font-semibold text-[#0B2419] hover:bg-[#E4B956] whitespace-nowrap shrink-0"
                      >
                        Unirse
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Adaptive AI Summary */}
            {profile && (
              <div className="rounded-2xl border border-[#D4A843]/25 bg-[#102E20] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-[#F5C542]" />
                    <h2 className="font-display text-lg font-semibold text-[#F7F4EC]">
                      Memoria de tu Compañero Bot
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenProfile}
                    className="text-xs font-semibold text-[#F5C542] hover:underline whitespace-nowrap"
                  >
                    Ver detalle
                  </button>
                </div>

                <p className="text-sm leading-relaxed text-[#CBD8D1]">
                  {profile.last_adaptation_note}
                </p>

                <div className="grid grid-cols-2 gap-3 border-t border-white/10 pt-3 text-xs">
                  <div>
                    <span className="text-[#9FB2A7]">Engaño (Bluff)</span>
                    <div className="font-mono-tabular text-base font-semibold text-[#F7F4EC]">
                      {Math.round(profile.bluff_rate * 100)}%
                    </div>
                  </div>
                  <div>
                    <span className="text-[#9FB2A7]">Tendencia A Ley</span>
                    <div className="font-mono-tabular text-base font-semibold text-[#F7F4EC]">
                      {Math.round(profile.ley_tendency * 100)}%
                    </div>
                  </div>
                  <div>
                    <span className="text-[#9FB2A7]">Agresividad</span>
                    <div className="font-mono-tabular text-base font-semibold text-[#F7F4EC]">
                      {Math.round(profile.aggression_score * 100)}%
                    </div>
                  </div>
                  <div>
                    <span className="text-[#9FB2A7]">Confianza Consultas</span>
                    <div className="font-mono-tabular text-base font-semibold text-[#F7F4EC]">
                      {Math.round(profile.query_trust * 100)}%
                    </div>
                  </div>
                </div>
              </div>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
};
