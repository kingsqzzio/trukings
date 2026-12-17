import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  attachLobbySocket,
  attachSocket,
  createRoom,
  detachLobbySocket,
  detachSocket,
  findActiveRoomForUser,
  findRoomByCodeOrId,
  handleUserAction,
  leaveRoom,
  listOpenRooms,
  sanitizeStateForUser,
} from './src/server/gameManager.ts';

import {
  getPartnerProfile,
  hydratePartnerProfile,
  resetPartnerProfile,
  updateProfileDisplayName,
} from './src/server/profileStore.ts';
import {
  getOrGenerateVoiceClip,
  getVoicePackManifest,
} from './src/server/voicePackService.ts';
import type { GameMode, KingsUser, PartnerProfile, PlayerAction } from './src/shared/trucoTypes.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const BASE_PATH = '/trukings';
const TRUKINGS_FIREBASE_WEB_CLIENT_ID =
  '398666941265-pobjnguvd1nm7g2tpvle430oju00vghc.apps.googleusercontent.com';
const LEGACY_KINGSHUB_WEB_CLIENT_ID =
  '976480043021-b16viobhjrjsvrtbno66o5c8sjdjmb69.apps.googleusercontent.com';
const SESSION_COOKIE_NAME = 'trukings_session';
const SESSION_MAX_AGE_SECONDS = 12 * 60 * 60; // 12 hours
const SESSION_HMAC_KEY =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

interface CachedGoogleUser {
  user: KingsUser;
  nonce?: string;
  expMs: number;
}

const googleTokenCache = new Map<string, CachedGoogleUser>();

function signSessionToken(user: KingsUser): string {
  const payload = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    exp: Date.now() + SESSION_MAX_AGE_SECONDS * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_HMAC_KEY).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): KingsUser | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    if (!encoded || !sig) return null;

    const expectedSig = crypto
      .createHmac('sha256', SESSION_HMAC_KEY)
      .update(encoded)
      .digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      id?: string;
      email?: string;
      name?: string;
      role?: string;
      exp?: number;
    };
    if (!parsed?.id || !parsed?.email || typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
      return null;
    }
    return {
      id: parsed.id,
      email: parsed.email,
      name: parsed.name || parsed.email.split('@')[0] || 'Jugador',
      role: parsed.role || 'member',
      isPremium: true,
    };
  } catch {
    return null;
  }
}

function parseCookies(req: http.IncomingMessage): Record<string, string> {
  const raw = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'string') return out;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function buildSessionCookieHeader(req: http.IncomingMessage, token: string, maxAgeSeconds: number): string {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const isHttps =
    (typeof forwardedProto === 'string' && forwardedProto.split(',')[0].trim() === 'https') ||
    Boolean((req.socket as { encrypted?: boolean })?.encrypted);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly',
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

async function verifyGoogleIdToken(
  idToken: string,
  expectedRawNonce?: string
): Promise<KingsUser | null> {
  const trimmed = idToken.trim();
  if (!trimmed || trimmed.length > 4096) return null;

  const expectedHashedNonce =
    expectedRawNonce && expectedRawNonce.trim().length > 0
      ? sha256Hex(expectedRawNonce.trim())
      : undefined;

  const cached = googleTokenCache.get(trimmed);
  if (cached && cached.expMs > Date.now()) {
    if (!expectedHashedNonce || cached.nonce === expectedHashedNonce) {
      return cached.user;
    }
    return null;
  }
  if (cached) {
    googleTokenCache.delete(trimmed);
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(trimmed)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!resp.ok) return null;

    const payload = (await resp.json()) as {
      sub?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
      aud?: string;
      azp?: string;
      iss?: string;
      nonce?: string;
      exp?: string | number;
    };

    const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
    const issValid =
      !payload.iss ||
      payload.iss === 'accounts.google.com' ||
      payload.iss === 'https://accounts.google.com';
    const expSec = Number(payload.exp || 0);
    const expMs = Number.isFinite(expSec) && expSec > 0 ? expSec * 1000 : 0;

    const configuredClientId = (process.env.GOOGLE_WEB_CLIENT_ID || '').trim();
    const allowedAudiences = new Set<string>([
      TRUKINGS_FIREBASE_WEB_CLIENT_ID,
      LEGACY_KINGSHUB_WEB_CLIENT_ID,
    ]);
    if (configuredClientId) {
      allowedAudiences.add(configuredClientId);
    }
    const audValid = Boolean(
      (payload.aud && allowedAudiences.has(payload.aud)) ||
      (payload.azp && allowedAudiences.has(payload.azp))
    );
    const nonceValid =
      !payload.nonce ||
      !expectedHashedNonce ||
      payload.nonce === expectedHashedNonce ||
      payload.nonce === expectedRawNonce;

    if (
      !payload.sub ||
      !payload.email ||
      !emailVerified ||
      !issValid ||
      !audValid ||
      !nonceValid ||
      expMs <= Date.now()
    ) {
      return null;
    }

    const user: KingsUser = {
      id: `google_${payload.sub}`,
      email: payload.email.trim().toLowerCase(),
      name: (payload.name || payload.email.split('@')[0] || 'Jugador Google').trim().slice(0, 32),
      role: 'member',
      isPremium: true,
    };

    googleTokenCache.set(trimmed, {
      user,
      nonce: payload.nonce,
      expMs: Math.min(expMs, Date.now() + 5 * 60_000),
    });
    return user;
  } catch {
    return null;
  }
}

function extractKingsUser(
  req: http.IncomingMessage,
  queryUserId?: string,
  queryUserName?: string,
  queryUserEmail?: string
): KingsUser {
  const headerId = req.headers['x-kings-user-id'];
  const headerEmail = req.headers['x-kings-user-email'];
  const headerRole = req.headers['x-kings-user-role'];

  const idStr = Array.isArray(headerId) ? headerId[0] : headerId;
  const emailStr = Array.isArray(headerEmail) ? headerEmail[0] : headerEmail;
  const roleStr = Array.isArray(headerRole) ? headerRole[0] : headerRole;

  if (idStr && idStr.trim().length > 0) {
    const cleanEmail = (emailStr || `${idStr}@kings.qzz.io`).trim();
    const displayName = cleanEmail.split('@')[0] || 'Jugador Kings';
    return {
      id: idStr.trim(),
      email: cleanEmail,
      name: displayName,
      role: (roleStr || 'member').trim(),
      isPremium: true,
    };
  }

  // Signed stateless cookie session (e.g., Android APK Google Sign-In)
  const cookies = parseCookies(req);
  if (cookies[SESSION_COOKIE_NAME]) {
    const cookieUser = verifySessionToken(cookies[SESSION_COOKIE_NAME]);
    if (cookieUser) {
      return cookieUser;
    }
  }

  // Client linked canonical email (matching ChronoTask model)
  const rawLinkedHeader = req.headers['x-linked-email'];
  const rawLinkedEmail =
    (typeof rawLinkedHeader === 'string' && rawLinkedHeader.trim().toLowerCase()) ||
    (queryUserEmail && queryUserEmail.trim().toLowerCase()) ||
    undefined;

  // Fallback for local / preview environments without Kings Hub proxy headers
  const clientId =
    (typeof req.headers['x-client-id'] === 'string' && req.headers['x-client-id'].trim()) ||
    (queryUserId && queryUserId.trim()) ||
    'preview_player_1';
  const cleanName =
    (typeof req.headers['x-client-name'] === 'string' && req.headers['x-client-name'].trim()) ||
    (queryUserName && queryUserName.trim()) ||
    (rawLinkedEmail ? rawLinkedEmail.split('@')[0] : 'Jugador Local');

  const resolvedId =
    clientId && clientId !== 'preview_player_1'
      ? clientId
      : rawLinkedEmail
        ? `email_${rawLinkedEmail.replace(/[^a-zA-Z0-9_]/g, '_')}`
        : clientId;

  return {
    id: resolvedId,
    email: rawLinkedEmail || `${clientId}@local.preview`,
    name: cleanName,
    role: 'member',
    isPremium: true,
  };
}

function withSavedDisplayName(user: KingsUser): KingsUser {
  const profile = getPartnerProfile(user.id, user.email);
  if (profile.display_name && profile.display_name.trim().length > 0) {
    return { ...user, name: profile.display_name.trim() };
  }
  return user;
}

async function resolveRequestUser(req: http.IncomingMessage): Promise<KingsUser> {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const googleUser = await verifyGoogleIdToken(token);
      if (googleUser) return withSavedDisplayName(googleUser);
    }
  }
  return withSavedDisplayName(extractKingsUser(req));
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());

  // CORS support for Kings Hub proxy, direct Render calls, and APK WebView
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Methods',
        'GET, POST, PUT, DELETE, OPTIONS'
      );
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, x-client-id, x-client-name, x-linked-email, x-kings-user-id, x-kings-user-email, x-kings-user-role'
      );
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  const apiRouter = express.Router();

  apiRouter.get('/public-config', (_req: Request, res: Response) => {
    res.json({
      googleWebClientId: (
        process.env.GOOGLE_WEB_CLIENT_ID || TRUKINGS_FIREBASE_WEB_CLIENT_ID
      ).trim(),
    });
  });

  apiRouter.get('/apk/latest', async (req: Request, res: Response) => {
    const queryRepo = typeof req.query.repo === 'string' ? req.query.repo.trim() : '';
    const envRepo = (process.env.GITHUB_REPO || process.env.TRUKINGS_GITHUB_REPO || '').trim();
    const candidateRepo = queryRepo || envRepo;
    if (!candidateRepo || !/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(candidateRepo)) {
      res.status(404).json({ error: 'Repositorio APK no configurado' });
      return;
    }
    try {
      const ghHeaders: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'TruKings-Server',
      };
      const ghToken = (process.env.GITHUB_TOKEN || '').trim();
      if (ghToken) {
        ghHeaders.Authorization = `Bearer ${ghToken}`;
      }
      const ghResp = await fetch(
        `https://api.github.com/repos/${candidateRepo}/releases/latest`,
        { headers: ghHeaders }
      );
      if (!ghResp.ok) {
        res.status(ghResp.status).json({ error: 'No se pudo consultar la release de GitHub' });
        return;
      }
      const release = (await ghResp.json()) as {
        tag_name?: string;
        body?: string;
        assets?: { name?: string; browser_download_url?: string }[];
      };
      const tag = String(release.tag_name || '').trim();
      const body = String(release.body || '');
      const codeFromBody = Number(body.match(/versionCode:\s*(\d+)/)?.[1] || 0);
      const codeFromTag = Number(tag.match(/(\d+)$/)?.[1] || 0);
      const versionCode = codeFromBody || codeFromTag;
      const versionName =
        body.match(/versionName:\s*([^\s|\n]+)/)?.[1]?.trim() ||
        tag.replace(/^v/, '') ||
        `1.0.${versionCode}`;
      const apkAsset = (release.assets || []).find(
        (a) =>
          typeof a?.name === 'string' &&
          a.name.toLowerCase().endsWith('.apk') &&
          typeof a.browser_download_url === 'string' &&
          a.browser_download_url.startsWith('https://')
      );
      if (!versionCode || !apkAsset?.browser_download_url) {
        res.status(404).json({ error: 'No hay APK disponible en la release' });
        return;
      }
      res.json({
        version_code: versionCode,
        version_name: versionName,
        apk_url: apkAsset.browser_download_url,
      });
    } catch {
      res.status(502).json({ error: 'Error consultando actualizaciones' });
    }
  });

  // Kings Hub / Google APK session verification
  apiRouter.get('/auth/verify', async (req: Request, res: Response) => {
    const user = await resolveRequestUser(req);
    res.json({
      authenticated: true,
      user,
    });
  });

  // Google Sign-In exchange for Android APK (verifies ID Token with Google & issues signed HttpOnly session cookie)
  apiRouter.post('/auth/google', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    const rawBearer =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    if (!rawBearer) {
      res.status(401).json({ authenticated: false, error: 'Falta Bearer token de Google' });
      return;
    }

    const body = (req.body || {}) as { nonce?: unknown };
    const rawNonce = typeof body?.nonce === 'string' ? body.nonce.trim() : undefined;

    const rawUser = await verifyGoogleIdToken(rawBearer, rawNonce);
    if (!rawUser) {
      res.status(401).json({ authenticated: false, error: 'Token de Google inválido o expirado' });
      return;
    }

    const user = withSavedDisplayName(rawUser);
    const sessionToken = signSessionToken(user);
    res.setHeader('Set-Cookie', buildSessionCookieHeader(req, sessionToken, SESSION_MAX_AGE_SECONDS));
    const profile = getPartnerProfile(user.id, user.email);
    res.json({
      authenticated: true,
      user,
      profile,
    });
  });

  apiRouter.post('/auth/logout', (req: Request, res: Response) => {
    res.setHeader('Set-Cookie', buildSessionCookieHeader(req, '', 0));
    res.json({ ok: true });
  });

  apiRouter.get('/me', async (req: Request, res: Response) => {
    const user = await resolveRequestUser(req);
    const profile = getPartnerProfile(user.id, user.email);
    res.json({ user, profile });
  });

  apiRouter.get('/profile', async (req: Request, res: Response) => {
    const user = await resolveRequestUser(req);
    const profile = getPartnerProfile(user.id, user.email);
    res.json({ profile });
  });

  apiRouter.post('/profile/name', async (req: Request, res: Response) => {
    const user = await resolveRequestUser(req);
    const body = req.body as { name?: unknown };
    const rawName = typeof body?.name === 'string' ? body.name.trim().slice(0, 22) : '';
    if (rawName.length < 2) {
      res.status(400).json({ error: 'El nombre debe tener al menos 2 caracteres.' });
      return;
    }
    const profile = updateProfileDisplayName(user.id, user.email, rawName);
    const updatedUser: KingsUser = { ...user, name: rawName };
    const cookies = parseCookies(req);
    if (cookies[SESSION_COOKIE_NAME]) {
      const refreshedToken = signSessionToken(updatedUser);
      res.setHeader(
        'Set-Cookie',
        buildSessionCookieHeader(req, refreshedToken, SESSION_MAX_AGE_SECONDS)
      );
    }
    res.json({ profile, user: updatedUser });
  });

  apiRouter.post('/profile/hydrate', async (req: Request, res: Response) => {
    const user = await resolveRequestUser(req);
    const body = (req.body || {}) as { profile?: Partial<PartnerProfile> };
    if (!body.profile || typeof body.profile !== 'object') {
      res.status(400).json({ error: 'Perfil inválido para hidratación.' });
      return;
    }
    const profile = hydratePartnerProfile(user.id, user.email, body.profile);
    res.json({ profile });
  });

  apiRouter.post('/profile/reset', async (req: Request, res: Response) => {
    const user = await resolveRequestUser(req);
    const profile = resetPartnerProfile(user.id, user.email);
    res.json({ profile });
  });

  apiRouter.get('/my-active-room', async (req: Request, res: Response) => {
    const user = await resolveRequestUser(req);
    const active = findActiveRoomForUser(user.id);
    res.json({
      hasActiveRoom: Boolean(active),
      room: active,
    });
  });

  apiRouter.get('/rooms', async (req: Request, res: Response) => {
    const user = await resolveRequestUser(req);
    res.json({ rooms: listOpenRooms(user.id) });
  });


  apiRouter.post('/rooms', async (req: Request, res: Response) => {
    const user = await resolveRequestUser(req);
    const body = req.body as {
      mode?: GameMode;
      fillWithBots?: boolean;
      autoStart?: boolean;
    };
    const mode: GameMode = body.mode === '1v1' ? '1v1' : '2v2';
    const fillWithBots = body.fillWithBots !== false;
    const autoStart = Boolean(body.autoStart);

    const state = createRoom(mode, user, fillWithBots, autoStart);
    res.status(201).json({ state });
  });

  apiRouter.get('/rooms/:roomId', async (req: Request, res: Response) => {
    const user = await resolveRequestUser(req);
    const room = findRoomByCodeOrId(String(req.params.roomId || ''));
    if (!room) {
      res.status(404).json({ error: 'Sala no encontrada' });
      return;
    }
    res.json({ state: sanitizeStateForUser(room.state, user.id) });
  });

  apiRouter.post('/rooms/:roomId/leave', async (req: Request, res: Response) => {
    const user = await resolveRequestUser(req);
    const result = leaveRoom(String(req.params.roomId || ''), user);
    res.json({ ok: true, expired: result.expired });
  });

  apiRouter.get('/voice-pack/manifest', (_req: Request, res: Response) => {
    res.json(getVoicePackManifest());
  });

  apiRouter.get('/voice-pack/clip/:gender/:id', async (req: Request, res: Response) => {
    const rawGender = String(req.params.gender || '').toLowerCase();
    const gender = rawGender === 'female' ? 'female' : rawGender === 'male' ? 'male' : null;
    const id = String(req.params.id || '').trim();
    if (!gender || !id) {
      res.status(400).json({ error: 'Parámetros de voz inválidos' });
      return;
    }
    try {
      const wavBuffer = await getOrGenerateVoiceClip(gender, id);
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Content-Length', String(wavBuffer.length));
      res.send(wavBuffer);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'No se pudo generar el audio de voz';
      const status = message.includes('no encontrado') ? 404 : 503;
      res.status(status).json({ error: message });
    }
  });

  // Mount API on both /trukings/api and /api for proxy and standalone compatibility
  app.use(`${BASE_PATH}/api`, apiRouter);
  app.use('/api', apiRouter);

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true, slug: 'trukings' });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const rawUrl = request.url || '/';
    const parsedUrl = new URL(rawUrl, `http://${request.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname.replace(/\/+$/, '');

    if (
      pathname === `${BASE_PATH}/ws` ||
      pathname === '/ws' ||
      pathname.endsWith('/ws')
    ) {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, parsedUrl);
      });
    } else {
      console.warn(`[TruKings WS] Rejected upgrade for unknown pathname: ${pathname} from host: ${request.headers.host}`);
      socket.destroy();
    }
  });

  // Keep alive connection through Cloudflare/Render 55s idle timeouts
  const heartbeatInterval = setInterval(() => {
    wss.clients.forEach((client) => {
      if (client.readyState === 1 /* WebSocket.OPEN */) {
        try {
          client.ping();
        } catch {
          // Socket might have closed concurrently
        }
      }
    });
  }, 25000);

  server.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  wss.on('connection', (ws: WebSocket, request: http.IncomingMessage, parsedUrl: URL) => {
    const isLobby = parsedUrl.searchParams.get('lobby') === '1';
    if (isLobby) {
      attachLobbySocket(ws);
      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as { type?: string };
          if (msg.type === 'ping') {
            ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
          }
        } catch {
          // Ignore non-json frames
        }
      });
      ws.on('close', () => {
        detachLobbySocket(ws);
      });
      return;
    }

    const roomId = parsedUrl.searchParams.get('roomId') || '';
    const qUserId = parsedUrl.searchParams.get('clientId') || undefined;
    const qUserName = parsedUrl.searchParams.get('clientName') || undefined;
    const qUserEmail = parsedUrl.searchParams.get('clientEmail') || undefined;
    const user = withSavedDisplayName(extractKingsUser(request, qUserId, qUserName, qUserEmail));

    const room = attachSocket(roomId, user, ws);
    if (!room) {
      ws.send(JSON.stringify({ type: 'error', message: 'Sala no encontrada o expirada' }));
      ws.close();
      return;
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          action?: PlayerAction;
        };
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
          return;
        }
        if (msg.type === 'action' && msg.action) {
          const result = handleUserAction(room.state.roomId, user, msg.action);
          if (!result.ok && result.error) {
            ws.send(JSON.stringify({ type: 'error', message: result.error }));
          }
        }
      } catch {
        ws.send(JSON.stringify({ type: 'error', message: 'Mensaje inválido' }));
      }
    });

    ws.on('close', () => {
      detachSocket(room.state.roomId, user.id, ws);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    // Redirect root "/" to "/trukings/" so preview opens directly under basePath
    app.get('/', (_req, res) => {
      res.redirect(302, `${BASE_PATH}/`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.get('/', (_req, res) => {
      res.redirect(302, `${BASE_PATH}/`);
    });

    app.use(BASE_PATH, express.static(distDir));
    // Serve SPA index for any unmatched /trukings/* routes
    app.get(`${BASE_PATH}/*`, (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`TruKings server listening on http://0.0.0.0:${PORT}${BASE_PATH}/`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
