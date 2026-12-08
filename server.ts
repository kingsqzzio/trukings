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

import { getPartnerProfile, resetPartnerProfile } from './src/server/profileStore.ts';
import type { GameMode, KingsUser, PlayerAction } from './src/shared/trucoTypes.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const BASE_PATH = '/trukings';

function extractKingsUser(req: http.IncomingMessage, queryUserId?: string, queryUserName?: string): KingsUser {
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

  // Fallback for local / preview environments without Kings Hub proxy headers
  const clientId =
    (typeof req.headers['x-client-id'] === 'string' && req.headers['x-client-id'].trim()) ||
    (queryUserId && queryUserId.trim()) ||
    'preview_player_1';
  const cleanName =
    (typeof req.headers['x-client-name'] === 'string' && req.headers['x-client-name'].trim()) ||
    (queryUserName && queryUserName.trim()) ||
    'Jugador Local';

  return {
    id: clientId,
    email: `${clientId}@local.preview`,
    name: cleanName,
    role: 'member',
    isPremium: true,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());

  const apiRouter = express.Router();

  // Kings Hub compatible auth verification fallback
  apiRouter.get('/auth/verify', (req: Request, res: Response) => {
    const user = extractKingsUser(req);
    res.json({
      authenticated: true,
      user,
    });
  });

  apiRouter.get('/me', (req: Request, res: Response) => {
    const user = extractKingsUser(req);
    const profile = getPartnerProfile(user.id, user.email);
    res.json({ user, profile });
  });

  apiRouter.get('/profile', (req: Request, res: Response) => {
    const user = extractKingsUser(req);
    const profile = getPartnerProfile(user.id, user.email);
    res.json({ profile });
  });

  apiRouter.post('/profile/reset', (req: Request, res: Response) => {
    const user = extractKingsUser(req);
    const profile = resetPartnerProfile(user.id, user.email);
    res.json({ profile });
  });

  apiRouter.get('/my-active-room', (req: Request, res: Response) => {
    const user = extractKingsUser(req);
    const active = findActiveRoomForUser(user.id);
    res.json({
      hasActiveRoom: Boolean(active),
      room: active,
    });
  });

  apiRouter.get('/rooms', (req: Request, res: Response) => {
    const user = extractKingsUser(req);
    res.json({ rooms: listOpenRooms(user.id) });
  });


  apiRouter.post('/rooms', (req: Request, res: Response) => {
    const user = extractKingsUser(req);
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

  apiRouter.get('/rooms/:roomId', (req: Request, res: Response) => {
    const user = extractKingsUser(req);
    const room = findRoomByCodeOrId(String(req.params.roomId || ''));
    if (!room) {
      res.status(404).json({ error: 'Sala no encontrada' });
      return;
    }
    res.json({ state: sanitizeStateForUser(room.state, user.id) });
  });

  apiRouter.post('/rooms/:roomId/leave', (req: Request, res: Response) => {
    const user = extractKingsUser(req);
    const result = leaveRoom(String(req.params.roomId || ''), user);
    res.json({ ok: true, expired: result.expired });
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
    const pathname = parsedUrl.pathname;

    if (pathname === `${BASE_PATH}/ws` || pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, parsedUrl);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket, request: http.IncomingMessage, parsedUrl: URL) => {
    const isLobby = parsedUrl.searchParams.get('lobby') === '1';
    if (isLobby) {
      attachLobbySocket(ws);
      ws.on('close', () => {
        detachLobbySocket(ws);
      });
      return;
    }

    const roomId = parsedUrl.searchParams.get('roomId') || '';
    const qUserId = parsedUrl.searchParams.get('clientId') || undefined;
    const qUserName = parsedUrl.searchParams.get('clientName') || undefined;
    const user = extractKingsUser(request, qUserId, qUserName);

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
