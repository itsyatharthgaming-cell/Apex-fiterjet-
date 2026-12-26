import type { LiveryId } from './types';

export interface MpPlayerInfo {
  id: string;
  slot: number; // 0..3
  name: string;
  liveryId: LiveryId;
  isHost: boolean;
  finished: boolean;
  finishTime: number | null;
}

export interface MpRoomState {
  code: string;
  phase: 'lobby' | 'playing' | 'finished';
  players: MpPlayerInfo[];
  raceStartMs: number | null;
  trackSeed: number;
}

export interface MpPeerTelemetry {
  id: string;
  slot: number;
  s: number;
  lap: number;
  totalProgress: number;
  offsetX: number;
  offsetY: number;
  speed: number;
  bankAngle: number;
  pitchAngle: number;
  barrelRollAngle: number;
  afterburner: number;
  boostActive: boolean;
  finished: boolean;
  finishTime: number;
}

export type ClientToServerMsg =
  | { type: 'create_room'; name: string; liveryId: LiveryId }
  | { type: 'join_room'; code: string; name: string; liveryId: LiveryId }
  | { type: 'update_player'; name?: string; liveryId?: LiveryId }
  | { type: 'start_race' }
  | { type: 'state_update'; state: Omit<MpPeerTelemetry, 'id' | 'slot'> }
  | { type: 'player_finished' }
  | { type: 'rematch' }
  | { type: 'leave_room' };

export type ServerToClientMsg =
  | { type: 'room_joined'; yourId: string; yourSlot: number; room: MpRoomState }
  | { type: 'room_state'; room: MpRoomState }
  | { type: 'race_start'; room: MpRoomState; serverNowMs: number }
  | { type: 'peer_state'; peer: MpPeerTelemetry }
  | { type: 'error'; message: string };
