import { Capacitor } from '@capacitor/core';
import type {
  ClientToServerMsg,
  MpPeerTelemetry,
  MpRoomState,
  ServerToClientMsg,
} from './multiplayerTypes';
import type { LiveryId } from './types';

export interface MultiplayerCallbacks {
  onStatusChange?: (status: 'connecting' | 'connected' | 'disconnected') => void;
  onRoomJoined?: (yourId: string, yourSlot: number, room: MpRoomState) => void;
  onRoomState?: (room: MpRoomState) => void;
  onRaceStart?: (room: MpRoomState, serverNowMs: number) => void;
  onPeerState?: (peer: MpPeerTelemetry) => void;
  onError?: (message: string) => void;
}

export const DEFAULT_NATIVE_MP_SERVER_URL = 'https://mach-four-multiplayer.onrender.com';

function normalizeWsUrl(rawUrl: string): string {
  let normalized = rawUrl.trim().replace(/\/+$/, '');
  if (normalized.startsWith('https://')) {
    normalized = 'wss://' + normalized.slice('https://'.length);
  } else if (normalized.startsWith('http://')) {
    normalized = 'ws://' + normalized.slice('http://'.length);
  }
  if (!normalized.endsWith('/ws')) {
    normalized += '/ws';
  }
  return normalized;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private callbacks: MultiplayerCallbacks;
  private pendingQueue: ClientToServerMsg[] = [];
  private closedByUser = false;

  public yourId: string | null = null;
  public yourSlot: number = 0;
  public room: MpRoomState | null = null;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
  }

  private getWsUrl(): string {
    const customUrl = (import.meta.env.VITE_MP_SERVER_URL as string | undefined)?.trim();
    if (customUrl) {
      return normalizeWsUrl(customUrl);
    }
    if (Capacitor.isNativePlatform()) {
      return normalizeWsUrl(DEFAULT_NATIVE_MP_SERVER_URL);
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const wsUrl = this.getWsUrl();
    if (!wsUrl) {
      this.callbacks.onStatusChange?.('disconnected');
      this.callbacks.onError?.(
        'Online multiplayer needs your game server hosted online (e.g. Render free tier). Solo racing works offline inside the APK.'
      );
      return;
    }
    this.closedByUser = false;
    this.callbacks.onStatusChange?.('connecting');
    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.addEventListener('open', () => {
        this.callbacks.onStatusChange?.('connected');
        while (this.pendingQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
          const msg = this.pendingQueue.shift();
          if (msg) ws.send(JSON.stringify(msg));
        }
      });

      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ServerToClientMsg;
          switch (msg.type) {
            case 'room_joined':
              this.yourId = msg.yourId;
              this.yourSlot = msg.yourSlot;
              this.room = msg.room;
              this.callbacks.onRoomJoined?.(msg.yourId, msg.yourSlot, msg.room);
              break;
            case 'room_state':
              this.room = msg.room;
              this.callbacks.onRoomState?.(msg.room);
              break;
            case 'race_start':
              this.room = msg.room;
              this.callbacks.onRaceStart?.(msg.room, msg.serverNowMs);
              break;
            case 'peer_state':
              this.callbacks.onPeerState?.(msg.peer);
              break;
            case 'error':
              this.callbacks.onError?.(msg.message);
              break;
          }
        } catch {
          // ignore malformed frames
        }
      });

      ws.addEventListener('close', () => {
        this.ws = null;
        this.callbacks.onStatusChange?.('disconnected');
        if (!this.closedByUser) {
          this.room = null;
        }
      });

      ws.addEventListener('error', () => {
        this.callbacks.onError?.('Could not reach multiplayer server.');
      });
    } catch {
      this.callbacks.onStatusChange?.('disconnected');
      this.callbacks.onError?.('WebSocket connection failed.');
    }
  }

  private send(msg: ClientToServerMsg): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    } else {
      this.pendingQueue.push(msg);
      this.connect();
    }
  }

  public createRoom(name: string, liveryId: LiveryId): void {
    this.send({ type: 'create_room', name, liveryId });
  }

  public joinRoom(code: string, name: string, liveryId: LiveryId): void {
    this.send({ type: 'join_room', code, name, liveryId });
  }

  public updatePlayer(name: string, liveryId: LiveryId): void {
    this.send({ type: 'update_player', name, liveryId });
  }

  public startRace(): void {
    this.send({ type: 'start_race' });
  }

  public sendState(state: Omit<MpPeerTelemetry, 'id' | 'slot'>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'state_update', state }));
  }

  public reportFinished(): void {
    this.send({ type: 'player_finished' });
  }

  public rematch(): void {
    this.send({ type: 'rematch' });
  }

  public leaveRoom(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave_room' }));
    }
    this.room = null;
    this.yourId = null;
    this.pendingQueue = [];
  }

  public dispose(): void {
    this.closedByUser = true;
    this.leaveRoom();
    this.ws?.close();
    this.ws = null;
  }
}
