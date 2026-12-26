import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { FinishModal, PauseModal } from './components/Modals';
import { MultiplayerLobby } from './components/MultiplayerLobby';
import { TitleScreen } from './components/TitleScreen';
import { initializeAdMob, REPLAY_AD_INTERVAL, showRewardedAd } from './game/ads';
import { MachFourEngine } from './game/engine';
import { MultiplayerClient } from './game/multiplayerClient';
import type { MpRoomState } from './game/multiplayerTypes';
import { TOTAL_LAPS } from './game/raceSim';
import type { GamePhase, HudSnapshot, LiveryId, RaceFinishStats } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  countdownValue: 3,
  countdownActive: false,
  position: 4,
  totalRacers: 4,
  lap: 1,
  totalLaps: TOTAL_LAPS,
  raceTime: 0,
  sectorName: 'HARBOR STRAIGHT',
  biomeId: 'harbor',
  biomeName: 'GOLDEN HARBOR',
  biomeAccentHex: '#fbbf24',
  speedKmh: 0,
  mach: 0,
  boostEnergy: 100,
  boostActive: false,
  isDrafting: false,
  slipstreamCharge: 0,
  barrelRollReady: true,
  barrelRollCooldownRatio: 0,
  gatesHit: 0,
  overtakes: 0,
  gateStreak: 0,
  cameraMode: 'TAIL',
  muted: false,
  standings: [],
  minimapJets: [],
  trackName: 'GOLDEN HARBOR GP',
  trackSeed: 0,
  minimapPoints: [],
  startLinePoint: { x: 0.5, y: 0.5 },
  rivalTags: [],
  bannerText: null,
  bannerTone: 'gold',
  bannerSeq: 0,
  callout: null,
  bestRaceTime: null,
  isNewRecord: false,
  playerBestLap: 0,
  playerBarrelRolls: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MachFourEngine | null>(null);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [selectedLivery, setSelectedLivery] = useState<LiveryId>(() => {
    try {
      const saved = localStorage.getItem('mach_four_livery_v1') as LiveryId | null;
      if (
        saved === 'apex_gold' ||
        saved === 'storm_cobalt' ||
        saved === 'crimson_fury' ||
        saved === 'arctic_ghost'
      ) {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'apex_gold';
  });
  const [finishStats, setFinishStats] = useState<RaceFinishStats | null>(null);
  const replayCountRef = useRef(0);

  // Room-code multiplayer state
  const mpRef = useRef<MultiplayerClient | null>(null);
  const [mpLobbyOpen, setMpLobbyOpen] = useState(false);
  const [mpInitialCode, setMpInitialCode] = useState('');
  const [mpStatus, setMpStatus] = useState<'connecting' | 'connected' | 'disconnected'>('disconnected');
  const [mpRoom, setMpRoom] = useState<MpRoomState | null>(null);
  const [mpYourId, setMpYourId] = useState<string | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    void initializeAdMob();

    const engine = new MachFourEngine(
      container,
      {
        onHudUpdate: (snap) => setHud(snap),
        onPhaseChange: (nextPhase) => {
          setPhase(nextPhase);
          if (nextPhase !== 'gameover') setFinishStats(null);
        },
        onFinish: (stats) => setFinishStats(stats),
      },
      autostart
    );
    engineRef.current = engine;

    const mp = new MultiplayerClient({
      onStatusChange: (status) => setMpStatus(status),
      onRoomJoined: (yourId, _yourSlot, room) => {
        setMpError(null);
        setMpYourId(yourId);
        setMpRoom(room);
      },
      onRoomState: (room) => {
        setMpRoom(room);
        engine.applyMultiplayerRoomResults(room);
      },
      onRaceStart: (room) => {
        setMpError(null);
        setMpRoom(room);
        setMpLobbyOpen(false);
        const slot = mp.yourSlot;
        engine.startMultiplayerRace(room, slot, {
          onLocalState: (st) => mp.sendState(st),
          onLocalFinish: () => mp.reportFinished(),
        });
      },
      onPeerState: (peer) => {
        engine.applyRemotePeerState(peer);
      },
      onError: (msg) => setMpError(msg),
    });
    mpRef.current = mp;

    const roomParam = params.get('room');
    if (roomParam) {
      setMpInitialCode(roomParam.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5));
      setMpLobbyOpen(true);
      mp.connect();
    }

    return () => {
      mp.dispose();
      mpRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    engineRef.current?.startRace(true);
  }, []);

  const handleReplay = useCallback(async () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    replayCountRef.current += 1;
    if (replayCountRef.current % REPLAY_AD_INTERVAL === 0) {
      const ok = await showRewardedAd('replay');
      if (!ok) return;
    }
    engineRef.current?.startRace(true);
  }, []);

  const handleResume = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    engineRef.current?.resumeRace();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pauseRace();
  }, []);

  const handleReturnTitle = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    engineRef.current?.returnToTitle();
  }, []);

  const handleSelectLivery = useCallback((id: LiveryId) => {
    setSelectedLivery(id);
    engineRef.current?.selectLivery(id);
  }, []);

  const handleCycleCamera = useCallback(() => {
    engineRef.current?.cycleCamera();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleTouchSteer = useCallback((x: number, y: number) => {
    engineRef.current?.setTouchSteer(x, y);
  }, []);

  const handleTouchBoost = useCallback((active: boolean) => {
    engineRef.current?.setTouchBoost(active);
  }, []);

  const handleTouchBrake = useCallback((active: boolean) => {
    engineRef.current?.setTouchBrake(active);
  }, []);

  const handleTriggerRoll = useCallback((dir: -1 | 1) => {
    engineRef.current?.triggerRoll(dir);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0d1624]">
      {/* Isolated WebGL canvas container — React HUD re-renders never tear it down */}
      <div ref={mountRef} className="fixed inset-0 z-0 h-full w-full" />

      {phase === 'title' && (
        <TitleScreen
          selectedLivery={selectedLivery}
          bestRaceTime={hud.bestRaceTime}
          muted={hud.muted}
          onSelectLivery={handleSelectLivery}
          onStart={handleStart}
          onOpenMultiplayer={() => {
            setMpError(null);
            setMpLobbyOpen(true);
            mpRef.current?.connect();
          }}
          onToggleMute={handleToggleMute}
        />
      )}

      {mpLobbyOpen && phase === 'title' && (
        <MultiplayerLobby
          connectionStatus={mpStatus}
          room={mpRoom}
          yourId={mpYourId}
          errorMsg={mpError}
          selectedLivery={selectedLivery}
          initialCode={mpInitialCode}
          onSelectLivery={handleSelectLivery}
          onCreateRoom={(name, liv) => {
            setMpError(null);
            mpRef.current?.createRoom(name, liv);
          }}
          onJoinRoom={(code, name, liv) => {
            setMpError(null);
            mpRef.current?.joinRoom(code, name, liv);
          }}
          onUpdateProfile={(name, liv) => mpRef.current?.updatePlayer(name, liv)}
          onStartRace={async () => {
            const ok = await showRewardedAd('multiplayer_start');
            if (!ok) return;
            mpRef.current?.startRace();
          }}
          onLeaveRoom={() => {
            mpRef.current?.leaveRoom();
            setMpRoom(null);
            setMpYourId(null);
          }}
          onClose={() => setMpLobbyOpen(false)}
        />
      )}

      {(phase === 'playing' || phase === 'paused') && (
        <GameHud
          hud={hud}
          onCycleCamera={handleCycleCamera}
          onToggleMute={handleToggleMute}
          onPause={handlePause}
          onRestart={handleReplay}
          onTouchSteer={handleTouchSteer}
          onTouchBoost={handleTouchBoost}
          onTouchBrake={handleTouchBrake}
          onTriggerRoll={handleTriggerRoll}
        />
      )}

      {phase === 'paused' && (
        <PauseModal onResume={handleResume} onRestart={handleReplay} onTitle={handleReturnTitle} />
      )}

      {phase === 'gameover' && finishStats && (
        <FinishModal
          stats={finishStats}
          onRaceAgain={handleReplay}
          onTitle={handleReturnTitle}
        />
      )}

    </main>
  );
}
