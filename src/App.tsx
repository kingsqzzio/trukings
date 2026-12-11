import { useCallback, useEffect, useRef, useState } from 'react';
import { GameTable } from './components/GameTable';
import { LobbyView } from './components/LobbyView';
import { PartnerProfileDrawer } from './components/PartnerProfileDrawer';
import { RulesModal } from './components/RulesModal';
import type {
  GameMode,
  KingsUser,
  PartnerProfile,
  PlayerAction,
  RoomSummary,
  TrucoGameState,
} from './shared/trucoTypes';
import {
  type ActiveRoomInfo,
  buildLobbyWebSocketUrl,
  buildRoomWebSocketUrl,
  clearActiveRoomCode,
  createGameRoom,
  fetchMyActiveRoom,
  fetchOpenRooms,
  leaveGameRoom,
  logoutSession,
  resetPartnerProfileApi,
  saveActiveRoomCode,
  updateProfileDisplayNameApi,
  verifySession,
} from './utils/apiClient';
import { soundFx } from './utils/soundFx';

export default function App() {
  const [user, setUser] = useState<KingsUser | null>(null);
  const [profile, setProfile] = useState<PartnerProfile | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [activeRoom, setActiveRoom] = useState<ActiveRoomInfo | null>(null);
  const [loadingRooms, setLoadingRooms] = useState(false);


  const [gameState, setGameState] = useState<TrucoGameState | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const lobbyWsRef = useRef<WebSocket | null>(null);
  const activeRoomRef = useRef<string | null>(null);
  const prevStateRef = useRef<TrucoGameState | null>(null);

  const showError = useCallback((msg: string) => {
    setErrorBanner(msg);
    setTimeout(() => {
      setErrorBanner((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  const loadRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const list = await fetchOpenRooms();
      setRooms(list);
    } catch {
      // Ignore transient poll errors
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  const closeSocket = useCallback(() => {
    activeRoomRef.current = null;
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
  }, []);

  const connectToRoom = useCallback(
    (roomIdOrCode: string) => {
      closeSocket();
      activeRoomRef.current = roomIdOrCode;

      const ws = new WebSocket(buildRoomWebSocketUrl(roomIdOrCode));
      wsRef.current = ws;

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data) as {
            type?: string;
            state?: TrucoGameState;
            partnerProfile?: PartnerProfile;
            message?: string;
            reason?: string;
          };
          if (msg.type === 'state_update' && msg.state) {
            const prev = prevStateRef.current;
            const next = msg.state;

            // Synthesized Web Audio FX transitions and Web Speech API vocalization
            if (prev) {
              if (next.handNumber !== prev.handNumber) {
                soundFx.playDeal();
              } else if (next.currentBazaCards.length > prev.currentBazaCards.length) {
                soundFx.playCardSnap();
              }

              // Pronounce EVERY newly added bubble independently (fixes missed Quiero/No quiero when same seat replaces a bubble)
              const prevKeys = new Set(
                prev.bubbles.map((b) => `${b.seat}:${b.timestamp}:${b.text}`)
              );
              const freshBubbles = next.bubbles.filter(
                (b) => !prevKeys.has(`${b.seat}:${b.timestamp}:${b.text}`)
              );
              if (freshBubbles.length > 0) {
                soundFx.playCanto();
                const latest = freshBubbles[freshBubbles.length - 1];
                soundFx.speakCanto(latest.text);
              }

              if (prev.phase !== 'MATCH_END' && next.phase === 'MATCH_END') {
                soundFx.playVictory();
                clearActiveRoomCode();
                setActiveRoom(null);
              }
            } else if (next.roomCode && next.phase !== 'MATCH_END') {
              saveActiveRoomCode(next.roomCode);
            }

            if (next.phase !== 'MATCH_END' && next.scores[0] < 24 && next.scores[1] < 24) {
              saveActiveRoomCode(next.roomCode);
            }

            prevStateRef.current = next;
            setGameState(next);
            if (msg.partnerProfile) {
              setProfile(msg.partnerProfile);
            }
          } else if (msg.type === 'room_expired') {
            closeSocket();
            clearActiveRoomCode();
            prevStateRef.current = null;
            setGameState(null);
            setActiveRoom(null);
            if (typeof window !== 'undefined' && window.location.search.includes('room=')) {
              window.history.replaceState({}, '', window.location.pathname);
            }
            loadRooms();
            showError(msg.reason || 'La mesa finalizó.');
          } else if (msg.type === 'error' && msg.message) {
            if (msg.message.includes('expirada') || msg.message.includes('no encontrada')) {
              closeSocket();
              clearActiveRoomCode();
              prevStateRef.current = null;
              setGameState(null);
              setActiveRoom(null);
              if (typeof window !== 'undefined' && window.location.search.includes('room=')) {
                window.history.replaceState({}, '', window.location.pathname);
              }
              loadRooms();
            }
            showError(msg.message);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (activeRoomRef.current === roomIdOrCode) {
          setTimeout(() => {
            if (activeRoomRef.current === roomIdOrCode) {
              connectToRoom(roomIdOrCode);
            }
          }, 1500);
        }
      };
    },
    [closeSocket, showError]
  );

  useEffect(() => {
    let mounted = true;
    verifySession()
      .then(({ user: u, profile: p }) => {
        if (!mounted) return;
        setUser(u);
        setProfile(p);
        loadRooms();

        const params = new URLSearchParams(window.location.search);
        const inviteRoom = params.get('room');
        if (inviteRoom) {
          clearActiveRoomCode();
          connectToRoom(inviteRoom.trim().toUpperCase());
        } else {
          fetchMyActiveRoom().then((active) => {
            if (!mounted) return;
            if (active) {
              setActiveRoom(active);
            }
          });
        }
      })

      .catch(() => {
        if (!mounted) return;
        setUser({
          id: 'local_fallback',
          email: 'player@local.preview',
          name: 'Jugador',
          role: 'member',
          isPremium: true,
        });
      });

    return () => {
      mounted = false;
    };
  }, [loadRooms, connectToRoom]);

  // Real-time WebSocket subscription for Lobby open rooms
  useEffect(() => {
    if (!user || gameState) {
      if (lobbyWsRef.current) {
        lobbyWsRef.current.close();
        lobbyWsRef.current = null;
      }
      return;
    }

    const ws = new WebSocket(buildLobbyWebSocketUrl());
    lobbyWsRef.current = ws;

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data) as { type?: string; rooms?: RoomSummary[] };
        if (msg.type === 'rooms_update' && Array.isArray(msg.rooms)) {
          setRooms(msg.rooms);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    return () => {
      ws.close();
      if (lobbyWsRef.current === ws) {
        lobbyWsRef.current = null;
      }
    };
  }, [user, gameState]);

  useEffect(() => {
    return () => {
      closeSocket();
    };
  }, [closeSocket]);

  const handleCreateRoom = async (
    mode: GameMode,
    fillWithBots: boolean,
    autoStart: boolean
  ) => {
    try {
      const created = await createGameRoom({ mode, fillWithBots, autoStart });
      prevStateRef.current = created;
      setGameState(created);
      connectToRoom(created.roomId);
      if (autoStart) soundFx.playDeal();
    } catch {
      showError('No se pudo crear la mesa. Intenta de nuevo.');
    }
  };

  const handleJoinRoom = (roomIdOrCode: string) => {
    connectToRoom(roomIdOrCode);
  };

  const handleSendAction = (action: PlayerAction) => {
    soundFx.unlock();
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'action', action }));
    } else if (wsRef.current && wsRef.current.readyState === WebSocket.CONNECTING) {
      wsRef.current.addEventListener(
        'open',
        () => {
          wsRef.current?.send(JSON.stringify({ type: 'action', action }));
        },
        { once: true }
      );
    } else {
      const roomId = activeRoomRef.current || gameState?.roomId;
      if (roomId) {
        connectToRoom(roomId);
        setTimeout(() => {
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'action', action }));
          } else {
            showError('Reconectando con la mesa...');
          }
        }, 900);
      } else {
        showError('Reconectando con la mesa...');
      }
    }
  };

  const handleLeaveTable = async () => {
    const leavingRoomId = gameState?.roomId;
    closeSocket();
    clearActiveRoomCode();
    prevStateRef.current = null;
    setGameState(null);
    setActiveRoom(null);
    if (typeof window !== 'undefined' && window.location.search.includes('room=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    if (leavingRoomId) {
      await leaveGameRoom(leavingRoomId);
    }
    loadRooms();
    fetchMyActiveRoom().then(setActiveRoom);
  };

  const handleToggleMute = () => {
    const next = !muted;
    soundFx.muted = next;
    if (next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    setMuted(next);
  };

  const handleResetProfile = async () => {
    try {
      const reset = await resetPartnerProfileApi();
      setProfile(reset);
    } catch {
      showError('No se pudo reiniciar el perfil de IA.');
    }
  };

  const handleSaveDisplayName = async (name: string): Promise<boolean> => {
    try {
      const updated = await updateProfileDisplayNameApi(name);
      setUser((prev) => (prev ? { ...prev, name: updated.user.name } : updated.user));
      setProfile(updated.profile);
      return true;
    } catch {
      showError('No se pudo guardar tu nombre en el perfil.');
      return false;
    }
  };

  const handleLogout = async () => {
    closeSocket();
    clearActiveRoomCode();
    prevStateRef.current = null;
    setGameState(null);
    setActiveRoom(null);
    setProfileOpen(false);
    await logoutSession();
    // Outside Android APK, refresh session cleanly
    if (typeof window !== 'undefined' && !window.TruKingsNative?.signOut) {
      try {
        const { user: freshUser, profile: freshProfile } = await verifySession();
        setUser(freshUser);
        setProfile(freshProfile);
      } catch {
        // Ignore
      }
    }
  };

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B2419] text-[#F7F4EC]">
        <div className="text-sm font-medium text-[#CBD8D1]">Preparando mesa de TruKings...</div>
      </div>
    );
  }

  return (
    <>
      {gameState ? (
        <GameTable
          state={gameState}
          user={user}
          profile={profile}
          muted={muted}
          errorBanner={errorBanner}
          onToggleMute={handleToggleMute}
          onSendAction={handleSendAction}
          onLeaveTable={handleLeaveTable}
          onOpenRules={() => setRulesOpen(true)}
          onOpenProfile={() => setProfileOpen(true)}
        />
      ) : (
        <>
          {errorBanner && (
            <div className="pointer-events-none fixed top-4 left-1/2 -translate-x-1/2 z-50 rounded-lg border border-amber-400/50 bg-amber-950/95 px-4 py-2 text-xs sm:text-sm font-semibold text-amber-100 shadow-xl">
              {errorBanner}
            </div>
          )}
          <LobbyView
            user={user}
            profile={profile}
            rooms={rooms}
            activeRoom={activeRoom}
            loadingRooms={loadingRooms}
            onRefreshRooms={loadRooms}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onOpenRules={() => setRulesOpen(true)}
            onOpenProfile={() => setProfileOpen(true)}
            onSaveDisplayName={handleSaveDisplayName}
            onLogout={handleLogout}
          />
        </>
      )}


      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <PartnerProfileDrawer
        open={profileOpen}
        user={user}
        profile={profile}
        onClose={() => setProfileOpen(false)}
        onReset={handleResetProfile}
        onLogout={handleLogout}
      />
    </>
  );
}
