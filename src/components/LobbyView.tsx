import React, { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Bot, Check, Cloud, Download, LogOut, RefreshCw, ShieldCheck, Trophy, Users } from 'lucide-react';
import type { GameMode, KingsUser, PartnerProfile, RoomSummary } from '../shared/trucoTypes';
import { type ActiveRoomInfo, isLocalApkEnvironment, setLocalPlayerName } from '../utils/apiClient';
import {
  getUserVoicePreference,
  inferVoiceGenderFromName,
  setUserVoicePreference,
  soundFx,
  type UserVoicePreference,
} from '../utils/soundFx';
import { DECK_OPTIONS, useDeckStyle } from '../utils/deckTheme';
import { SpanishCard } from './SpanishCard';
import { VoicePackCard } from './VoicePackCard';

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
  onRequestLinkAccount?: () => void;
  onSaveDisplayName: (name: string) => Promise<boolean>;
  onLogout?: () => void;
  linkedEmail?: string | null;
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
  onRequestLinkAccount,
  onSaveDisplayName,
  onLogout,
  linkedEmail,
}) => {
  const [selectedMode, setSelectedMode] = useState<GameMode>('2v2');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [displayName, setDisplayName] = useState(user.name);
  const [savingName, setSavingName] = useState(false);
  const [nameSaved, setNameSaved] = useState(false);
  const [voicePref, setVoicePref] = useState<UserVoicePreference>(() => getUserVoicePreference());
  const [deckStyle, setDeckStyle] = useDeckStyle();

  useEffect(() => {
    setDisplayName(user.name);
  }, [user.name]);

  const isLocalApk = isLocalApkEnvironment();
  const nativeBridge = typeof window !== 'undefined' ? window.TruKingsNative : undefined;

  const persistName = async (candidate: string) => {
    const clean = candidate.trim().slice(0, 22);
    if (clean.length < 2 || clean === user.name) {
      if (clean) setLocalPlayerName(clean);
      return;
    }
    setSavingName(true);
    setNameSaved(false);
    const ok = await onSaveDisplayName(clean);
    setSavingName(false);
    if (ok) {
      setNameSaved(true);
      setTimeout(() => setNameSaved(false), 2400);
    }
  };

  const handleNameBlur = () => {
    void persistName(displayName);
  };

  const totalLost = profile
    ? profile.matches_lost ?? Math.max(0, profile.matches_played - profile.matches_won)
    : 0;
  const stats1v1 = profile?.stats_1v1 ?? { played: 0, won: 0, lost: 0 };
  const stats2v2 = profile?.stats_2v2 ?? { played: 0, won: 0, lost: 0 };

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
          <button
            type="button"
            onClick={onOpenProfile}
            title={linkedEmail ? `Sincronizado con ${linkedEmail}` : 'Vincular correo para sincronizar con la nube'}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors shrink-0 ${
              linkedEmail
                ? 'bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 hover:bg-emerald-500/25'
                : 'bg-white/5 border border-white/10 text-[#BAC8C0] hover:text-[#F5C542]'
            }`}
          >
            <Cloud className="h-3.5 w-3.5" />
            <span className="truncate max-w-[130px]">
              {linkedEmail ? linkedEmail.split('@')[0] : 'Sincronizar nube'}
            </span>
          </button>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-300 hover:text-rose-200 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Cerrar sesión</span>
            </button>
          )}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (!linkedEmail && isLocalApk && onRequestLinkAccount) {
                onRequestLinkAccount();
              } else {
                onOpenProfile();
              }
            }}
            title={linkedEmail ? `Sincronizado con ${linkedEmail}` : 'Elegir cuenta de Google para vincular'}
            className={`md:hidden inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
              linkedEmail
                ? 'border border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                : 'border border-[#D4A843]/40 bg-[#D4A843]/15 text-[#F5C542] hover:bg-[#D4A843]/25'
            }`}
          >
            <Cloud className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate max-w-[96px]">
              {linkedEmail ? linkedEmail.split('@')[0] : 'Vincular'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onCreateRoom('2v2', true, true)}
            className="rounded-lg bg-[#D4A843] px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-semibold text-[#0B2419] transition-colors hover:bg-[#E4B956] whitespace-nowrap shrink-0"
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

        {/* APK Cloud Sync Prompt (ChronoTask style: local-first + Google Account Selector) */}
        {isLocalApk && !linkedEmail && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-[#0F2C1E] px-5 py-4 shadow-lg">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300">
                <Cloud className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#F7F4EC]">
                  Sincroniza tu cuenta con Kings Hub Web
                </div>
                <p className="text-xs text-[#BAC8C0]">
                  Elige tu cuenta de Google para recuperar tu perfil, estadísticas y compañero bot desde Firebase.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => (onRequestLinkAccount ? onRequestLinkAccount() : onOpenProfile())}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-[#082015] hover:bg-emerald-400 whitespace-nowrap shrink-0"
            >
              <Cloud className="h-3.5 w-3.5" />
              <span>Vincular con Google</span>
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
                Mesa oficial de Truco Venezolano
              </h1>
            </div>

            {/* Interactive Mode Selector */}
            <div className="rounded-2xl border border-[#D4A843]/25 bg-[#102E20] p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#F7F4EC]">
                    Configurar Partida
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#BAC8C0]">
                    <span>
                      Conectado como <strong className="text-[#F7F4EC]">{user.name}</strong>
                    </span>
                    {onLogout && (
                      <button
                        type="button"
                        onClick={onLogout}
                        className="inline-flex items-center gap-1 rounded-md border border-red-400/35 bg-red-500/10 px-2 py-0.5 text-[11px] font-semibold text-red-200 hover:bg-red-500/20 transition-colors"
                      >
                        <LogOut className="h-3 w-3" />
                        <span>Cerrar sesión</span>
                      </button>
                    )}
                  </div>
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

              {/* Persistent Player Display Name (saved in server profile across sessions) */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void persistName(displayName);
                }}
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[230px]">
                  <label htmlFor="player-alias" className="text-xs font-medium text-[#BAC8C0] whitespace-nowrap">
                    Nombre en mesa:
                  </label>
                  <input
                    id="player-alias"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    onBlur={handleNameBlur}
                    maxLength={22}
                    placeholder="Tu nombre"
                    className="min-w-[140px] flex-1 max-w-[210px] rounded-lg border border-white/15 bg-[#0B2016] px-3 py-1.5 text-sm text-[#F7F4EC] focus:border-[#D4A843] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingName || displayName.trim().length < 2 || displayName.trim() === user.name}
                    className="rounded-lg border border-[#D4A843]/40 bg-[#D4A843]/15 px-3 py-1.5 text-xs font-semibold text-[#F5C542] hover:bg-[#D4A843]/25 disabled:opacity-40 whitespace-nowrap"
                  >
                    {savingName ? 'Guardando...' : 'Guardar'}
                  </button>
                  {nameSaved && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300">
                      <Check className="h-3.5 w-3.5" />
                      Guardado en perfil
                    </span>
                  )}
                </div>

                {/* Voice Gender Selector (Auto / Hombre / Mujer) */}
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-[#BAC8C0] whitespace-nowrap">Tu voz:</span>
                  <div className="flex rounded-lg border border-white/15 bg-[#0B2016] p-0.5 text-[11px] font-semibold">
                    {(
                      [
                        { id: 'auto', label: 'Auto' },
                        { id: 'male', label: 'Hombre' },
                        { id: 'female', label: 'Mujer' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setVoicePref(opt.id);
                          setUserVoicePreference(opt.id);
                          soundFx.unlock();
                          const resolved =
                            opt.id === 'auto' ? inferVoiceGenderFromName(displayName) : opt.id;
                          soundFx.speakCanto('¡Envido!', {
                            gender: resolved,
                            speakerId: user.id,
                          });
                        }}
                        className={`rounded-md px-2 py-1 transition-colors whitespace-nowrap ${
                          voicePref === opt.id
                            ? 'bg-[#D4A843] text-[#0B2419]'
                            : 'text-[#C8D4CD] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Mobile quick actions so Reglamento, Perfil IA y Actualizaciones APK are directly accessible on phones */}
                <div className="flex md:hidden flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenRules}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0B2016] px-3 py-1.5 text-xs font-medium text-[#D5E0D9] hover:bg-white/10"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-[#F5C542]" />
                    <span>Reglas</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenProfile}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0B2016] px-3 py-1.5 text-xs font-medium text-[#D5E0D9] hover:bg-white/10"
                  >
                    <Trophy className="h-3.5 w-3.5 text-[#F5C542]" />
                    <span>Perfil IA</span>
                  </button>
                  {nativeBridge?.checkForUpdates && (
                    <button
                      type="button"
                      onClick={() => nativeBridge.checkForUpdates?.()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A843]/40 bg-[#D4A843]/15 px-3 py-1.5 text-xs font-semibold text-[#F5C542] hover:bg-[#D4A843]/25"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Actualizar</span>
                    </button>
                  )}
                </div>
              </form>

              <VoicePackCard playerName={displayName || user.name} compact />

              {/* Deck Style Selector with Miniatures */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#E3ECE7]">Mazo de Cartas</span>
                  <span className="text-[#9FB2A7]">
                    {DECK_OPTIONS.find((d) => d.id === deckStyle)?.name}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {DECK_OPTIONS.map((opt) => {
                    const active = deckStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDeckStyle(opt.id)}
                        className={`flex items-center gap-2.5 rounded-xl border p-2 text-left transition-colors ${
                          active
                            ? 'border-[#D4A843] bg-[#163D2B] shadow-md'
                            : 'border-white/10 bg-[#0B2016] hover:border-white/25 hover:bg-[#102A1E]'
                        }`}
                      >
                        <SpanishCard
                          card={{ id: '1_oros', suit: 'oros', rank: 1 }}
                          deckStyle={opt.id}
                          size="xxs"
                          className="shrink-0"
                        />
                        <div className="min-w-0">
                          <div
                            className={`text-xs font-bold leading-tight truncate ${
                              active ? 'text-[#F5C542]' : 'text-[#F7F4EC]'
                            }`}
                          >
                            {opt.name}
                          </div>
                          <div className="mt-0.5 text-[10px] leading-tight text-[#9FB2A7] truncate">
                            {opt.subtitle}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live Deck & Mode Preview */}
              <div className="flex flex-wrap items-center justify-between gap-5 rounded-xl bg-[#0C2419] p-4">
                <div className="flex items-center gap-2.5">
                  <SpanishCard
                    card={{ id: '11_espadas', suit: 'espadas', rank: 11 }}
                    vira={{ id: '4_espadas', suit: 'espadas', rank: 4 }}
                    deckStyle={deckStyle}
                    size="sm"
                  />
                  <SpanishCard
                    card={{ id: '10_espadas', suit: 'espadas', rank: 10 }}
                    vira={{ id: '4_espadas', suit: 'espadas', rank: 4 }}
                    deckStyle={deckStyle}
                    size="sm"
                  />
                  <SpanishCard
                    card={{ id: '1_espadas', suit: 'espadas', rank: 1 }}
                    vira={{ id: '4_espadas', suit: 'espadas', rank: 4 }}
                    deckStyle={deckStyle}
                    size="sm"
                  />
                  <SpanishCard faceDown deckStyle={deckStyle} size="sm" />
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

            {/* Adaptive AI Summary & Match Win/Loss Statistics */}
            {profile && (
              <div className="rounded-2xl border border-[#D4A843]/25 bg-[#102E20] p-6 space-y-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-[#F5C542]" />
                    <h2 className="font-display text-lg font-semibold text-[#F7F4EC]">
                      Historial y Compañero Bot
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

                {/* Match Record Breakdown (Total, 1v1, 2v2) */}
                <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-white/10 bg-[#0B2016] p-3 text-center">
                  <div>
                    <div className="text-[11px] font-medium text-[#9FB2A7]">Total</div>
                    <div className="mt-1 font-mono-tabular text-sm font-bold text-[#F7F4EC]">
                      <span className="text-emerald-300">{profile.matches_won}G</span>
                      <span className="mx-1 text-white/35">/</span>
                      <span className="text-rose-300">{totalLost}P</span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#7E9488]">
                      {profile.matches_played} jugadas
                    </div>
                  </div>
                  <div className="border-x border-white/10 px-1">
                    <div className="text-[11px] font-medium text-[#9FB2A7]">1 vs 1</div>
                    <div className="mt-1 font-mono-tabular text-sm font-bold text-[#F7F4EC]">
                      <span className="text-emerald-300">{stats1v1.won}G</span>
                      <span className="mx-1 text-white/35">/</span>
                      <span className="text-rose-300">{stats1v1.lost}P</span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#7E9488]">
                      {stats1v1.played} jugadas
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-[#9FB2A7]">2 vs 2</div>
                    <div className="mt-1 font-mono-tabular text-sm font-bold text-[#F7F4EC]">
                      <span className="text-emerald-300">{stats2v2.won}G</span>
                      <span className="mx-1 text-white/35">/</span>
                      <span className="text-rose-300">{stats2v2.lost}P</span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#7E9488]">
                      {stats2v2.played} jugadas
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs font-semibold text-[#F5C542]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>Lectura actual del bot</span>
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
