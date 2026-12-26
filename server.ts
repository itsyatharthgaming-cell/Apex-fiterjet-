import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { randomBytes, randomInt } from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import type { LiveryId } from './src/game/types';
import type {
  ClientToServerMsg,
  MpPeerTelemetry,
  MpPlayerInfo,
  MpRoomState,
  ServerToClientMsg,
} from './src/game/multiplayerTypes';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_ROOMS = 200;
const MAX_PLAYERS_PER_ROOM = 4;
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VALID_LIVERIES = new Set<LiveryId>([
  'apex_gold',
  'storm_cobalt',
  'crimson_fury',
  'arctic_ghost',
]);

interface ClientRecord {
  id: string;
  ws: WebSocket;
  roomCode: string | null;
  slot: number;
  name: string;
  liveryId: LiveryId;
  finished: boolean;
  finishTime: number | null;
  lastMsgWindowStart: number;
  msgCountInWindow: number;
  isAlive: boolean;
}

interface RoomRecord {
  code: string;
  phase: 'lobby' | 'playing' | 'finished';
  hostId: string;
  clients: Map<string, ClientRecord>;
  raceStartMs: number | null;
  trackSeed: number;
  createdAtMs: number;
}

const rooms = new Map<string, RoomRecord>();

function sanitizeCallsign(raw: unknown): string {
  if (typeof raw !== 'string') return 'PILOT';
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9 _-]/g, '').trim().slice(0, 12);
  return cleaned || 'PILOT';
}

function sanitizeLivery(raw: unknown): LiveryId {
  if (typeof raw === 'string' && VALID_LIVERIES.has(raw as LiveryId)) {
    return raw as LiveryId;
  }
  return 'apex_gold';
}

function sanitizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  return code.length === 5 ? code : null;
}

function clampFinite(val: unknown, min: number, max: number, fallback = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return val < min ? min : val > max ? max : val;
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += ROOM_CODE_ALPHABET[randomInt(0, ROOM_CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
}

function serializeRoom(room: RoomRecord): MpRoomState {
  const players: MpPlayerInfo[] = Array.from(room.clients.values())
    .sort((a, b) => a.slot - b.slot)
    .map((c) => ({
      id: c.id,
      slot: c.slot,
      name: c.name,
      liveryId: c.liveryId,
      isHost: c.id === room.hostId,
      finished: c.finished,
      finishTime: c.finishTime,
    }));
  return {
    code: room.code,
    phase: room.phase,
    players,
    raceStartMs: room.raceStartMs,
    trackSeed: room.trackSeed,
  };
}

function sendJson(ws: WebSocket, msg: ServerToClientMsg): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastRoom(room: RoomRecord, msg: ServerToClientMsg, excludeId?: string): void {
  const data = JSON.stringify(msg);
  for (const client of room.clients.values()) {
    if (excludeId && client.id === excludeId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(data);
    }
  }
}

function pickOpenSlot(room: RoomRecord): number {
  const taken = new Set<number>();
  for (const c of room.clients.values()) taken.add(c.slot);
  for (let s = 0; s < MAX_PLAYERS_PER_ROOM; s++) {
    if (!taken.has(s)) return s;
  }
  return -1;
}

function removeClientFromRoom(client: ClientRecord): void {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;

  room.clients.delete(client.id);
  if (room.clients.size === 0) {
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === client.id) {
    const next = Array.from(room.clients.values()).sort((a, b) => a.slot - b.slot)[0];
    if (next) room.hostId = next.id;
  }
  broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });

  wss.on('connection', (ws: WebSocket) => {
    const client: ClientRecord = {
      id: randomBytes(8).toString('hex'),
      ws,
      roomCode: null,
      slot: 0,
      name: 'PILOT',
      liveryId: 'apex_gold',
      finished: false,
      finishTime: null,
      lastMsgWindowStart: Date.now(),
      msgCountInWindow: 0,
      isAlive: true,
    };

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (rawBuf) => {
      // Lightweight per-socket rate limiter (max 45 msgs / second)
      const now = Date.now();
      if (now - client.lastMsgWindowStart > 1000) {
        client.lastMsgWindowStart = now;
        client.msgCountInWindow = 0;
      }
      client.msgCountInWindow += 1;
      if (client.msgCountInWindow > 45) return;

      let msg: ClientToServerMsg;
      try {
        const parsed = JSON.parse(rawBuf.toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') return;
        msg = parsed as ClientToServerMsg;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'create_room': {
          removeClientFromRoom(client);
          if (rooms.size >= MAX_ROOMS) {
            sendJson(ws, { type: 'error', message: 'Server is full right now. Try again shortly.' });
            return;
          }
          const code = generateRoomCode();
          client.name = sanitizeCallsign(msg.name);
          client.liveryId = sanitizeLivery(msg.liveryId);
          client.slot = 0;
          client.finished = false;
          client.finishTime = null;
          client.roomCode = code;

          const room: RoomRecord = {
            code,
            phase: 'lobby',
            hostId: client.id,
            clients: new Map([[client.id, client]]),
            raceStartMs: null,
            trackSeed: randomInt(1000, 999000),
            createdAtMs: now,
          };
          rooms.set(code, room);
          sendJson(ws, {
            type: 'room_joined',
            yourId: client.id,
            yourSlot: client.slot,
            room: serializeRoom(room),
          });
          break;
        }

        case 'join_room': {
          const code = sanitizeRoomCode(msg.code);
          if (!code) {
            sendJson(ws, { type: 'error', message: 'Enter a valid 5-character room code.' });
            return;
          }
          const room = rooms.get(code);
          if (!room) {
            sendJson(ws, { type: 'error', message: `Room ${code} was not found.` });
            return;
          }
          if (room.phase !== 'lobby') {
            sendJson(ws, { type: 'error', message: 'That race already started.' });
            return;
          }
          const openSlot = pickOpenSlot(room);
          if (openSlot < 0) {
            sendJson(ws, { type: 'error', message: 'That room is full (4/4 players).' });
            return;
          }

          removeClientFromRoom(client);
          client.name = sanitizeCallsign(msg.name);
          client.liveryId = sanitizeLivery(msg.liveryId);
          client.slot = openSlot;
          client.finished = false;
          client.finishTime = null;
          client.roomCode = code;
          room.clients.set(client.id, client);

          const state = serializeRoom(room);
          sendJson(ws, { type: 'room_joined', yourId: client.id, yourSlot: client.slot, room: state });
          broadcastRoom(room, { type: 'room_state', room: state }, client.id);
          break;
        }

        case 'update_player': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          if (!room || room.phase !== 'lobby') return;
          if (msg.name !== undefined) client.name = sanitizeCallsign(msg.name);
          if (msg.liveryId !== undefined) client.liveryId = sanitizeLivery(msg.liveryId);
          broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
          break;
        }

        case 'start_race': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          if (!room || room.hostId !== client.id || room.phase !== 'lobby') return;
          room.phase = 'playing';
          room.raceStartMs = Date.now() + 3000; // synchronized 3-second real countdown
          room.trackSeed = randomInt(1000, 999000); // fresh random track every multiplayer race!
          for (const c of room.clients.values()) {
            c.finished = false;
            c.finishTime = null;
          }
          broadcastRoom(room, {
            type: 'race_start',
            room: serializeRoom(room),
            serverNowMs: Date.now(),
          });
          break;
        }

        case 'state_update': {
          if (!client.roomCode || !msg.state || typeof msg.state !== 'object') return;
          const room = rooms.get(client.roomCode);
          if (!room || room.phase !== 'playing') return;

          const st = msg.state;
          const peer: MpPeerTelemetry = {
            id: client.id,
            slot: client.slot,
            s: clampFinite(st.s, 0, 20000),
            lap: Math.round(clampFinite(st.lap, 1, 10, 1)),
            totalProgress: clampFinite(st.totalProgress, -100, 60000),
            offsetX: clampFinite(st.offsetX, -60, 60),
            offsetY: clampFinite(st.offsetY, -40, 40),
            speed: clampFinite(st.speed, 0, 500),
            bankAngle: clampFinite(st.bankAngle, -Math.PI, Math.PI),
            pitchAngle: clampFinite(st.pitchAngle, -Math.PI * 0.5, Math.PI * 0.5),
            barrelRollAngle: clampFinite(st.barrelRollAngle, -Math.PI * 4, Math.PI * 4),
            afterburner: clampFinite(st.afterburner, 0, 1),
            boostActive: Boolean(st.boostActive),
            finished: client.finished,
            finishTime: client.finishTime ?? 0,
          };
          broadcastRoom(room, { type: 'peer_state', peer }, client.id);
          break;
        }

        case 'player_finished': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          if (!room || room.phase !== 'playing' || client.finished || room.raceStartMs === null) return;
          // Server-authoritative real finish time prevents client clock tampering
          client.finished = true;
          client.finishTime = Math.max(0.1, (Date.now() - room.raceStartMs) / 1000);
          const allDone = Array.from(room.clients.values()).every((c) => c.finished);
          if (allDone) room.phase = 'finished';
          broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
          break;
        }

        case 'rematch': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          if (!room || room.hostId !== client.id) return;
          room.phase = 'lobby';
          room.raceStartMs = null;
          room.trackSeed = randomInt(1000, 999000);
          for (const c of room.clients.values()) {
            c.finished = false;
            c.finishTime = null;
          }
          broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
          break;
        }

        case 'leave_room': {
          removeClientFromRoom(client);
          break;
        }
      }
    });

    ws.on('close', () => {
      removeClientFromRoom(client);
    });

    ws.on('error', () => {
      removeClientFromRoom(client);
    });
  });

  // Periodic keep-alive ping & stale room cleanup
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      ws.ping();
    }
    const cutoff = Date.now() - 2 * 60 * 60 * 1000;
    for (const [code, room] of rooms.entries()) {
      if (room.clients.size === 0 || room.createdAtMs < cutoff) {
        rooms.delete(code);
      }
    }
  }, 30000);

  wss.on('close', () => clearInterval(heartbeat));

  const distDir = path.resolve(process.cwd(), 'dist');
  const serveDist = () => {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('App build not found.');
      }
    });
  };

  if (!IS_PROD) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } catch (err) {
      if (fs.existsSync(path.join(distDir, 'index.html'))) {
        serveDist();
      } else {
        throw err;
      }
    }
  } else {
    serveDist();
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MACH FOUR server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
