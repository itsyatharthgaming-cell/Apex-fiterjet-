import { Capacitor } from '@capacitor/core';
import { useState } from 'react';
import { Copy, Check, Users, Play, X, LogIn, Plus, Link2 } from 'lucide-react';
import { DEFAULT_NATIVE_MP_SERVER_URL } from '../game/multiplayerClient';
import type { MpRoomState } from '../game/multiplayerTypes';
import { LIVERY_PRESETS, type LiveryId } from '../game/types';

interface MultiplayerLobbyProps {
  connectionStatus: 'connecting' | 'connected' | 'disconnected';
  room: MpRoomState | null;
  yourId: string | null;
  errorMsg: string | null;
  selectedLivery: LiveryId;
  initialCode?: string;
  onSelectLivery: (id: LiveryId) => void;
  onCreateRoom: (name: string, liveryId: LiveryId) => void;
  onJoinRoom: (code: string, name: string, liveryId: LiveryId) => void;
  onUpdateProfile: (name: string, liveryId: LiveryId) => void;
  onStartRace: () => void;
  onLeaveRoom: () => void;
  onClose: () => void;
}

export function MultiplayerLobby({
  connectionStatus,
  room,
  yourId,
  errorMsg,
  selectedLivery,
  initialCode = '',
  onSelectLivery,
  onCreateRoom,
  onJoinRoom,
  onUpdateProfile,
  onStartRace,
  onLeaveRoom,
  onClose,
}: MultiplayerLobbyProps) {
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem('mach_four_callsign_v1') || 'PILOT';
    } catch {
      return 'PILOT';
    }
  });
  const [codeInput, setCodeInput] = useState(initialCode.toUpperCase().slice(0, 5));
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const saveCallsign = (raw: string) => {
    const clean = raw.toUpperCase().replace(/[^A-Z0-9 _-]/g, '').slice(0, 12);
    setName(clean);
    try {
      localStorage.setItem('mach_four_callsign_v1', clean || 'PILOT');
    } catch {
      // ignore
    }
    if (room) onUpdateProfile(clean || 'PILOT', selectedLivery);
  };

  const handleLiveryPick = (id: LiveryId) => {
    onSelectLivery(id);
    if (room) onUpdateProfile(name || 'PILOT', id);
  };

  const copyCode = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // fallback ignore
    }
  };

  const copyInviteLink = async () => {
    if (!room) return;
    const base = Capacitor.isNativePlatform()
      ? DEFAULT_NATIVE_MP_SERVER_URL
      : window.location.origin;
    const url = `${base}/?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // fallback ignore
    }
  };

  const isHost = Boolean(room && room.players.find((p) => p.id === yourId)?.isHost);
  const slots = [0, 1, 2, 3].map((slot) => room?.players.find((p) => p.slot === slot) ?? null);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060c18]/78 p-3 sm:p-4">
      <div
        className="flex max-h-[92dvh] w-full max-w-lg flex-col gap-3.5 overflow-y-auto border border-sky-400/45 bg-[#091220]/96 p-4 shadow-[0_24px_70px_rgba(0,0,0,0.65)] sm:gap-5 sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-label="Play with friends multiplayer lobby"
      >
        <div className="flex items-start justify-between border-b border-white/15 pb-3.5">
          <div>
            <div className="font-display flex items-center gap-2 text-xs font-semibold tracking-[0.24em] text-sky-300">
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>MULTIPLAYER SQUADRON</span>
            </div>
            <h2 className="font-display mt-1 text-3xl font-bold italic tracking-wide text-white">
              {room ? `ROOM ${room.code}` : 'PLAY WITH FRIENDS'}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => {
              if (room) onLeaveRoom();
              onClose();
            }}
            aria-label="Close multiplayer lobby"
            className="flex h-9 w-9 items-center justify-center border border-white/20 bg-white/5 text-slate-200 hover:border-amber-300 hover:text-amber-300 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Callsign & livery selector */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="mp-callsign" className="font-display text-[11px] font-semibold tracking-[0.2em] text-slate-300">
              YOUR CALLSIGN
            </label>
            <input
              id="mp-callsign"
              type="text"
              value={name}
              onChange={(e) => saveCallsign(e.target.value)}
              placeholder="PILOT"
              maxLength={12}
              className="font-display border border-white/25 bg-[#060e1c] px-3 py-2 text-base font-bold tracking-wider text-white outline-none focus:border-sky-400"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {LIVERY_PRESETS.map((preset) => {
              const active = preset.id === selectedLivery;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleLiveryPick(preset.id)}
                  className={`font-display flex items-center gap-1.5 border px-2.5 py-1.5 text-xs font-bold tracking-wider cursor-pointer ${
                    active
                      ? 'border-amber-300 bg-amber-400/18 text-white'
                      : 'border-white/20 bg-white/5 text-slate-300 hover:border-white/50'
                  }`}
                >
                  <span
                    className="inline-block h-3 w-3 border border-black/40"
                    style={{ backgroundColor: preset.swatchHex }}
                    aria-hidden="true"
                  />
                  <span>{preset.callsign}</span>
                </button>
              );
            })}
          </div>
        </div>

        {errorMsg && (
          <div className="border border-rose-400/60 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200">
            {errorMsg}
          </div>
        )}

        {!room ? (
          /* Create or Join view */
          <div className="flex flex-col gap-4 border-t border-white/10 pt-4">
            <button
              type="button"
              onClick={() => onCreateRoom(name || 'PILOT', selectedLivery)}
              className="font-display flex w-full items-center justify-center gap-2 bg-amber-400 px-5 py-3 text-lg font-bold italic tracking-wider text-[#08101d] hover:bg-amber-300 cursor-pointer"
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
              <span>CREATE ROOM</span>
            </button>

            <div className="flex items-center gap-2">
              <div className="h-px flex-1 bg-white/15" />
              <span className="font-display text-[11px] font-semibold tracking-[0.22em] text-slate-400">
                OR JOIN WITH CODE
              </span>
              <div className="h-px flex-1 bg-white/15" />
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5))}
                placeholder="ABCDE"
                maxLength={5}
                aria-label="Room code"
                className="font-display min-w-0 flex-1 border border-white/25 bg-[#060e1c] px-3 py-2.5 text-center text-xl font-bold tracking-[0.26em] text-amber-300 outline-none placeholder:text-slate-600 focus:border-sky-400"
              />
              <button
                type="button"
                disabled={codeInput.length !== 5}
                onClick={() => onJoinRoom(codeInput, name || 'PILOT', selectedLivery)}
                className="font-display flex shrink-0 items-center gap-2 border border-sky-400/70 bg-sky-500/20 px-4 py-2.5 text-sm font-bold tracking-[0.16em] text-sky-200 hover:bg-sky-500/35 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>JOIN</span>
              </button>
            </div>

            {connectionStatus === 'connecting' && (
              <div className="text-center text-xs text-slate-400">Connecting to multiplayer server...</div>
            )}
          </div>
        ) : (
          /* Active Room Lobby view */
          <div className="flex flex-col gap-4 border-t border-white/10 pt-4">
            <div className="flex items-center justify-between gap-2 border border-amber-300/40 bg-amber-400/10 px-4 py-3">
              <div>
                <div className="font-display text-[10px] font-semibold tracking-[0.22em] text-amber-200">
                  SHARE CODE WITH FRIENDS
                </div>
                <div
                  className="font-display text-3xl font-bold tracking-[0.28em] text-amber-300"
                  data-testid="room-code"
                >
                  {room.code}
                </div>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={copyCode}
                  className="font-display flex items-center gap-1.5 border border-amber-300/50 bg-[#0a1322] px-3 py-2 text-xs font-bold tracking-wider text-amber-200 hover:bg-amber-400/20 cursor-pointer"
                >
                  {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedCode ? 'COPIED' : 'CODE'}</span>
                </button>
                <button
                  type="button"
                  onClick={copyInviteLink}
                  className="font-display flex items-center gap-1.5 border border-sky-300/50 bg-[#0a1322] px-3 py-2 text-xs font-bold tracking-wider text-sky-200 hover:bg-sky-400/20 cursor-pointer"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                  <span>{copiedLink ? 'COPIED' : 'LINK'}</span>
                </button>
              </div>
            </div>

            {/* 4-Jet Squadron Slots */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="Room players">
              {slots.map((p, idx) => {
                const preset = p ? LIVERY_PRESETS.find((l) => l.id === p.liveryId) : null;
                return (
                  <div
                    key={idx}
                    className={`flex items-center justify-between border px-3 py-2.5 text-sm ${
                      p
                        ? p.id === yourId
                          ? 'border-amber-300/60 bg-amber-400/12 text-white'
                          : 'border-sky-400/40 bg-sky-500/10 text-slate-100'
                        : 'border-dashed border-white/15 bg-white/3 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-display text-xs font-bold text-slate-400">P{idx + 1}</span>
                      {p && preset && (
                        <span
                          className="inline-block h-3.5 w-1.5"
                          style={{ backgroundColor: preset.accentHex }}
                          aria-hidden="true"
                        />
                      )}
                      <span className="font-display font-bold tracking-wider">
                        {p ? p.name : 'WAITING FOR FRIEND'}
                      </span>
                    </div>
                    {p && (
                      <span className="font-display text-[10px] font-bold tracking-[0.18em] text-amber-300">
                        {p.isHost ? 'HOST' : p.id === yourId ? 'YOU' : 'FRIEND'}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-2.5">
              {isHost ? (
                <button
                  type="button"
                  onClick={onStartRace}
                  data-testid="mp-start-btn"
                  className="font-display flex flex-1 items-center justify-center gap-2 bg-amber-400 px-5 py-3.5 text-lg font-bold italic tracking-wider text-[#08101d] hover:bg-amber-300 cursor-pointer"
                >
                  <Play className="h-5 w-5 fill-[#08101d]" aria-hidden="true" />
                  <span>START RACE ({room.players.length}/4)</span>
                </button>
              ) : (
                <div className="font-display flex flex-1 items-center justify-center border border-sky-400/35 bg-sky-500/10 px-4 py-3 text-sm font-bold tracking-[0.14em] text-sky-200">
                  WAITING FOR HOST TO START...
                </div>
              )}

              <button
                type="button"
                onClick={onLeaveRoom}
                className="font-display border border-white/25 bg-white/5 px-4 py-3.5 text-xs font-bold tracking-[0.16em] text-slate-300 hover:border-rose-400 hover:text-rose-200 cursor-pointer"
              >
                LEAVE
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
