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
  hydrateServerProfileApi,
  leaveGameRoom,
  logoutSession,
  openNativeGoogleAccountPicker,
  resetPartnerProfileApi,
  saveActiveRoomCode,
  setLocalPlayerName,
  updateProfileDisplayNameApi,
  verifySession,
} from './utils/apiClient';
import { getBotPersonality } from './shared/botPersonalities';
import {
  inferVoiceGenderFromName,
  resolveLocalUserVoiceGender,
  soundFx,
} from './utils/soundFx';
import {
  clearLinkedEmail,
  fetchProfileFromFirestore,
  getLinkedEmail,
  getRememberedEmails,
  saveProfileToFirestore,
  setLinkedEmail,
  subscribeToProfileFromFirestore,
} from './utils/firebase';
import { initVoicePackCache } from './utils/voicePackClient';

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

  const [linkedEmail, setLinkedEmailState] = useState<string | null>(() => getLinkedEmail());
  const [rememberedEmails, setRememberedEmailsState] = useState<string[]>(() => getRememberedEmails());

  const wsRef = useRef<WebSocket | null>(null);
  const lobbyWsRef = useRef<WebSocket | null>(null);
  const activeRoomRef = useRef<string | null>(null);
  const prevStateRef = useRef<TrucoGameState | null>(null);
  const profileRef = useRef<PartnerProfile | null>(null);
  const hydratedServerOnceRef = useRef<boolean>(false);
  const roomReconnectAttemptsRef = useRef(0);
  const intentionalCloseRef = useRef(false);
  const roomHeartbeatRef = useRef<NodeJS.Timeout | null>(null);
  const roomReconnectTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lobbyReconnectTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lobbyHeartbeatRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    initVoicePackCache().catch(() => {});
  }, []);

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
    intentionalCloseRef.current = true;
    activeRoomRef.current = null;
    roomReconnectAttemptsRef.current = 0;
    if (roomReconnectTimerRef.current) {
      clearTimeout(roomReconnectTimerRef.current);
      roomReconnectTimerRef.current = null;
    }
    if (roomHeartbeatRef.current) {
      clearInterval(roomHeartbeatRef.current);
      roomHeartbeatRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.onerror = null;
      wsRef.current.close();
      wsRef.current = null;
    }
  }, []);

  const connectToRoom = useCallback(
    (roomIdOrCode: string, preferDirect = false) => {
      if (!roomIdOrCode) return;
      intentionalCloseRef.current = false;

      // Avoid creating multiple sockets if already active and connecting/open to same room
      if (
        activeRoomRef.current === roomIdOrCode &&
        wsRef.current &&
        (wsRef.current.readyState === WebSocket.OPEN ||
          wsRef.current.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }

      if (roomReconnectTimerRef.current) {
        clearTimeout(roomReconnectTimerRef.current);
        roomReconnectTimerRef.current = null;
      }
      if (roomHeartbeatRef.current) {
        clearInterval(roomHeartbeatRef.current);
        roomHeartbeatRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
        wsRef.current = null;
      }

      activeRoomRef.current = roomIdOrCode;
      const targetUrl = buildRoomWebSocketUrl(roomIdOrCode, preferDirect);
      let ws: WebSocket;
      try {
        ws = new WebSocket(targetUrl);
      } catch (err) {
        console.warn('[TruKings] WebSocket constructor failed, retrying directly:', err);
        ws = new WebSocket(buildRoomWebSocketUrl(roomIdOrCode, true));
      }
      wsRef.current = ws;

      ws.onopen = () => {
        roomReconnectAttemptsRef.current = 0;
        // Start 25s keepalive ping to prevent proxy/Cloudflare/Render idle timeouts
        roomHeartbeatRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ type: 'ping' }));
            } catch {
              // Ignore ping send errors
            }
          }
        }, 25000);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data) as {
            type?: string;
            state?: TrucoGameState;
            partnerProfile?: PartnerProfile;
            message?: string;
            reason?: string;
          };
          if (msg.type === 'pong') {
            return;
          }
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

              // Pronounce EVERY newly added bubble independently
              const prevKeys = new Set(
                prev.bubbles.map((b) => `${b.seat}:${b.timestamp}:${b.text}`)
              );
              const freshBubbles = next.bubbles.filter(
                (b) => !prevKeys.has(`${b.seat}:${b.timestamp}:${b.text}`)
              );
              if (freshBubbles.length > 0) {
                soundFx.playCanto();
                const latest = freshBubbles[freshBubbles.length - 1];
                if (latest.text !== 'Respondió al compañero' && latest.text !== 'Seña al compañero') {
                  const speakerSeat = next.seats[latest.seat];
                  const gender = speakerSeat?.isBot
                    ? getBotPersonality(speakerSeat.botPersonalityId).gender
                    : speakerSeat?.id === user?.id
                      ? resolveLocalUserVoiceGender(speakerSeat.name)
                      : inferVoiceGenderFromName(speakerSeat?.name || latest.playerName);
                  soundFx.speakCanto(latest.text, {
                    gender,
                    speakerId: speakerSeat?.botPersonalityId || speakerSeat?.id || String(latest.seat),
                  });
                }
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
              const curr = profileRef.current;
              const srv = msg.partnerProfile;
              const serverIsBehind =
                curr &&
                (curr.matches_played > srv.matches_played ||
                  curr.hands_observed > srv.hands_observed);

              if (serverIsBehind && curr) {
                if (!hydratedServerOnceRef.current) {
                  hydratedServerOnceRef.current = true;
                  hydrateServerProfileApi(curr).catch(() => {});
                }
              } else {
                const progressed =
                  !curr ||
                  srv.hands_observed > curr.hands_observed ||
                  srv.matches_played > curr.matches_played;
                setProfile(srv);
                if (progressed) {
                  saveProfileToFirestore(srv).catch(() => {});
                }
              }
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

      ws.onerror = () => {
        // Fallback to direct Render backend immediately if initial proxy failed
        if (!preferDirect && activeRoomRef.current === roomIdOrCode) {
          try {
            ws.close();
          } catch {
            // Ignore
          }
        }
      };

      ws.onclose = () => {
        if (roomHeartbeatRef.current) {
          clearInterval(roomHeartbeatRef.current);
          roomHeartbeatRef.current = null;
        }

        if (intentionalCloseRef.current || activeRoomRef.current !== roomIdOrCode) {
          return;
        }

        const attempts = ++roomReconnectAttemptsRef.current;
        // On subsequent retries, always force direct Render host to bypass any failing proxy
        const shouldForceDirect = preferDirect || attempts >= 1;
        const delay = Math.min(1200 * Math.pow(1.5, Math.min(attempts - 1, 5)), 8000);

        roomReconnectTimerRef.current = setTimeout(() => {
          if (activeRoomRef.current === roomIdOrCode) {
            connectToRoom(roomIdOrCode, shouldForceDirect);
          }
        }, delay);
      };
    },
    [closeSocket, loadRooms, showError]
  );

  useEffect(() => {
    let mounted = true;
    verifySession()
      .then(({ user: u, profile: p }) => {
        if (!mounted) return;
        setUser(u);
        setProfile(p);

        // Kings Hub delegated auth automatically provides user.email
        if (u.email && u.email.includes('@') && !u.email.endsWith('@local.preview')) {
          setLinkedEmail(u.email);
          setLinkedEmailState(u.email);
          setRememberedEmailsState(getRememberedEmails());
        }

        // Recover existing cloud profile from user_data/<email>/profile/main if linked
        const targetEmail =
          getLinkedEmail() ||
          (u.email && u.email.includes('@') && !u.email.endsWith('@local.preview') ? u.email : null);

        if (targetEmail) {
          fetchProfileFromFirestore(targetEmail)
            .then((cloudP) => {
              if (!mounted) return;
              if (cloudP) {
                const cloudHasMore =
                  !p ||
                  cloudP.matches_played >= p.matches_played ||
                  cloudP.hands_observed >= p.hands_observed;
                if (cloudHasMore) {
                  setProfile(cloudP);
                  hydrateServerProfileApi(cloudP).catch(() => {});
                  if (
                    cloudP.display_name &&
                    cloudP.display_name !== 'Jugador' &&
                    cloudP.display_name !== 'Jugador Local' &&
                    (u.name === 'Jugador' || u.name === 'Jugador Local' || u.name === targetEmail.split('@')[0])
                  ) {
                    setLocalPlayerName(cloudP.display_name);
                    setUser((prev) => (prev ? { ...prev, name: cloudP.display_name! } : prev));
                  }
                } else if (p) {
                  saveProfileToFirestore(p, targetEmail).catch(() => {});
                }
              } else if (p && (p.matches_played > 0 || p.hands_observed > 0)) {
                saveProfileToFirestore(p, targetEmail).catch(() => {});
              }
            })
            .catch(() => {});
        } else if (p && (p.matches_played > 0 || p.hands_observed > 0)) {
          saveProfileToFirestore(p).catch(() => {});
        }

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

  // Bidirectional real-time Firestore sync on user_data/<email>/profile/main (ChronoTask architecture)
  useEffect(() => {
    if (!linkedEmail) return;
    const unsubscribe = subscribeToProfileFromFirestore(linkedEmail, (cloudProfile) => {
      let shouldHydrate = false;
      setProfile((prev) => {
        if (!prev || (cloudProfile.updated_at && cloudProfile.updated_at > (prev.updated_at || 0))) {
          shouldHydrate = true;
          return { ...prev, ...cloudProfile };
        }
        return prev;
      });
      if (shouldHydrate) {
        hydrateServerProfileApi(cloudProfile).catch(() => {});
      }
    });
    return () => {
      unsubscribe();
    };
  }, [linkedEmail]);

  // Real-time WebSocket subscription for Lobby open rooms
  useEffect(() => {
    if (!user || gameState) {
      if (lobbyReconnectTimerRef.current) {
        clearTimeout(lobbyReconnectTimerRef.current);
        lobbyReconnectTimerRef.current = null;
      }
      if (lobbyHeartbeatRef.current) {
        clearInterval(lobbyHeartbeatRef.current);
        lobbyHeartbeatRef.current = null;
      }
      if (lobbyWsRef.current) {
        lobbyWsRef.current.onclose = null;
        lobbyWsRef.current.onerror = null;
        lobbyWsRef.current.close();
        lobbyWsRef.current = null;
      }
      return;
    }

    let active = true;
    let lobbyAttempts = 0;

    const startLobbySocket = (preferDirect = false) => {
      if (!active) return;
      if (lobbyHeartbeatRef.current) {
        clearInterval(lobbyHeartbeatRef.current);
        lobbyHeartbeatRef.current = null;
      }
      if (lobbyWsRef.current) {
        lobbyWsRef.current.onclose = null;
        lobbyWsRef.current.onerror = null;
        lobbyWsRef.current.close();
        lobbyWsRef.current = null;
      }

      let ws: WebSocket;
      try {
        ws = new WebSocket(buildLobbyWebSocketUrl(preferDirect));
      } catch {
        ws = new WebSocket(buildLobbyWebSocketUrl(true));
      }
      lobbyWsRef.current = ws;

      ws.onopen = () => {
        lobbyAttempts = 0;
        lobbyHeartbeatRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ type: 'ping' }));
            } catch {
              // Ignore
            }
          }
        }, 25000);
      };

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

      ws.onerror = () => {
        if (!preferDirect && active) {
          try {
            ws.close();
          } catch {
            // Ignore
          }
        }
      };

      ws.onclose = () => {
        if (lobbyHeartbeatRef.current) {
          clearInterval(lobbyHeartbeatRef.current);
          lobbyHeartbeatRef.current = null;
        }
        if (!active) return;
        const attempts = ++lobbyAttempts;
        const delay = Math.min(2000 * Math.pow(1.5, Math.min(attempts - 1, 4)), 10000);
        lobbyReconnectTimerRef.current = setTimeout(() => {
          if (active) {
            startLobbySocket(preferDirect || attempts >= 1);
          }
        }, delay);
      };
    };

    startLobbySocket(false);

    return () => {
      active = false;
      if (lobbyReconnectTimerRef.current) {
        clearTimeout(lobbyReconnectTimerRef.current);
        lobbyReconnectTimerRef.current = null;
      }
      if (lobbyHeartbeatRef.current) {
        clearInterval(lobbyHeartbeatRef.current);
        lobbyHeartbeatRef.current = null;
      }
      if (lobbyWsRef.current) {
        lobbyWsRef.current.onclose = null;
        lobbyWsRef.current.onerror = null;
        lobbyWsRef.current.close();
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
        showError('Reconectando con la mesa de juego...');
        connectToRoom(roomId, true);
        if (wsRef.current) {
          wsRef.current.addEventListener(
            'open',
            () => {
              wsRef.current?.send(JSON.stringify({ type: 'action', action }));
            },
            { once: true }
          );
        }
      } else {
        showError('No hay mesa activa vinculada.');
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
    if (next) {
      soundFx.stopSpeech();
    }
    setMuted(next);
  };

  const handleResetProfile = async () => {
    try {
      const reset = await resetPartnerProfileApi();
      setProfile(reset);
      saveProfileToFirestore(reset, linkedEmail || undefined).catch(() => {});
    } catch {
      showError('No se pudo reiniciar el perfil de IA.');
    }
  };

  const handleSaveDisplayName = async (name: string): Promise<boolean> => {
    const clean = name.trim().slice(0, 22);
    if (clean.length < 2) return false;
    setLocalPlayerName(clean);
    setUser((prev) => (prev ? { ...prev, name: clean } : prev));
    try {
      const updated = await updateProfileDisplayNameApi(clean);
      setUser((prev) => (prev ? { ...prev, name: updated.user.name } : updated.user));
      setProfile(updated.profile);
      saveProfileToFirestore(updated.profile, linkedEmail || undefined).catch(() => {});
      return true;
    } catch {
      if (profileRef.current) {
        const localUpdated: PartnerProfile = {
          ...profileRef.current,
          display_name: clean,
          updated_at: Date.now(),
        };
        setProfile(localUpdated);
        saveProfileToFirestore(localUpdated, linkedEmail || undefined).catch(() => {});
        return true;
      }
      showError('No se pudo guardar tu nombre en el perfil.');
      return false;
    }
  };

  const handleLinkEmail = useCallback(
    async (email: string) => {
      const canonical = setLinkedEmail(email);
      if (!canonical) return;
      setLinkedEmailState(canonical);
      setRememberedEmailsState(getRememberedEmails());
      setUser((prev) =>
        prev
          ? {
              ...prev,
              email: canonical,
              name:
                prev.name === 'Jugador' || prev.name === 'Jugador Local' || prev.name.includes('@')
                  ? canonical.split('@')[0]
                  : prev.name,
            }
          : prev
      );

      try {
        const cloudP = await fetchProfileFromFirestore(canonical);
        if (cloudP) {
          setProfile(cloudP);
          hydratedServerOnceRef.current = true;
          hydrateServerProfileApi(cloudP).catch(() => {});
          if (
            cloudP.display_name &&
            cloudP.display_name !== 'Jugador' &&
            cloudP.display_name !== 'Jugador Local'
          ) {
            setLocalPlayerName(cloudP.display_name);
            setUser((prev) => (prev ? { ...prev, name: cloudP.display_name! } : prev));
          }
          showError(`¡Cuenta vinculada con ${canonical}! Perfil recuperado de Firestore.`);
        } else if (profileRef.current) {
          const toSave: PartnerProfile = {
            ...profileRef.current,
            userEmail: canonical,
            display_name: profileRef.current.display_name || canonical.split('@')[0],
          };
          await saveProfileToFirestore(toSave, canonical);
          hydrateServerProfileApi(toSave).catch(() => {});
          showError(`¡Cuenta vinculada con ${canonical}! Sincronización en la nube activa.`);
        }
      } catch {
        showError(`Cuenta vinculada con ${canonical}.`);
      }
      loadRooms();
    },
    [loadRooms, showError]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.__trukingsOnGoogleAccountSelected = (email: string) => {
      void handleLinkEmail(email);
    };
    window.__trukingsOnGoogleAccountCancelled = () => {
      // User dismissed native Google account picker
    };
    return () => {
      delete window.__trukingsOnGoogleAccountSelected;
      delete window.__trukingsOnGoogleAccountCancelled;
    };
  }, [handleLinkEmail]);

  const handleRequestLinkAccount = useCallback(() => {
    const openedNative = openNativeGoogleAccountPicker();
    if (!openedNative) {
      setProfileOpen(true);
    }
  }, []);

  const handleUnlinkEmail = () => {
    clearLinkedEmail();
    setLinkedEmailState(null);
    showError('Cuenta desvinculada de Firestore.');
  };

  const handleLogout = async () => {
    closeSocket();
    clearActiveRoomCode();
    clearLinkedEmail();
    setLinkedEmailState(null);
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
            onRequestLinkAccount={handleRequestLinkAccount}
            onSaveDisplayName={handleSaveDisplayName}
            onLogout={handleLogout}
            linkedEmail={linkedEmail}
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
        onLinkEmail={handleLinkEmail}
        onRequestLinkAccount={handleRequestLinkAccount}
        onUnlinkEmail={handleUnlinkEmail}
        linkedEmail={linkedEmail}
        rememberedEmails={rememberedEmails}
      />
    </>
  );
}
