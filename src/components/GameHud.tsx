import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Pause, RotateCcw, Volume2, VolumeX, Flame, Wind } from 'lucide-react';
import { formatRaceTime } from '../game/raceSim';
import type { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onRestart: () => void;
  onTouchSteer: (x: number, y: number) => void;
  onTouchBoost: (active: boolean) => void;
  onTouchBrake: (active: boolean) => void;
  onTriggerRoll: (dir: -1 | 1) => void;
  bannerVisible?: boolean;
}

const BANNER_COLOR_MAP = {
  gold: 'text-amber-300',
  cyan: 'text-sky-300',
  emerald: 'text-emerald-300',
  red: 'text-rose-400',
};

export function GameHud({
  hud,
  onCycleCamera,
  onToggleMute,
  onPause,
  onRestart,
  onTouchSteer,
  onTouchBoost,
  onTouchBrake,
  onTriggerRoll,
  bannerVisible = false,
}: GameHudProps) {
  // Trailing ghost boost bar for crisp visual feedback
  const [ghostBoost, setGhostBoost] = useState(hud.boostEnergy);
  useEffect(() => {
    if (hud.boostEnergy >= ghostBoost) {
      setGhostBoost(hud.boostEnergy);
    } else {
      const t = window.setTimeout(() => {
        setGhostBoost((prev) => Math.max(hud.boostEnergy, prev - 4.5));
      }, 60);
      return () => window.clearTimeout(t);
    }
  }, [hud.boostEnergy, ghostBoost]);

  // Independent multi-touch steering drag tracking (supports simultaneous buttons!)
  const steerPointerId = useRef<number | null>(null);
  const steerOrigin = useRef({ x: 0, y: 0 });
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });

  const handleSteerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    steerPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    steerOrigin.current = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 };
    const dx = Math.max(-1, Math.min(1, (e.clientX - steerOrigin.current.x) / 40));
    const dy = Math.max(-1, Math.min(1, -(e.clientY - steerOrigin.current.y) / 40));
    setKnobOffset({ x: dx * 28, y: -dy * 28 });
    onTouchSteer(dx, dy);
  };

  const handleSteerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (steerPointerId.current !== e.pointerId) return;
    const dx = Math.max(-1, Math.min(1, (e.clientX - steerOrigin.current.x) / 40));
    const dy = Math.max(-1, Math.min(1, -(e.clientY - steerOrigin.current.y) / 40));
    setKnobOffset({ x: dx * 28, y: -dy * 28 });
    onTouchSteer(dx, dy);
  };

  const handleSteerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (steerPointerId.current !== e.pointerId) return;
    steerPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onTouchSteer(0, 0);
  };

  const ordinal = (n: number) => (n === 1 ? 'ST' : n === 2 ? 'ND' : n === 3 ? 'RD' : 'TH');
  const machStr = hud.mach.toFixed(2);
  const boostPct = Math.max(0, Math.min(100, hud.boostEnergy));
  const ghostPct = Math.max(boostPct, Math.min(100, ghostBoost));
  const minimapPath = useMemo(() => {
    const pts = hud.minimapPoints;
    if (!pts.length) return '';
    return (
      pts
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${(p.x * 100).toFixed(1)} ${(p.y * 100).toFixed(1)}`)
        .join(' ') + ' Z'
    );
  }, [hud.trackSeed, hud.minimapPoints]);

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Screen-space projected rival jet tags */}
      {hud.rivalTags.map((tag) =>
        tag.visible ? (
          <div
            key={tag.id}
            style={{
              left: `${tag.screenX}%`,
              top: `${tag.screenY}%`,
              transform: 'translate(-50%, -100%)',
            }}
            className="absolute flex flex-col items-center"
          >
            <span
              className={`font-display tabular-nums hud-text-shadow whitespace-nowrap text-[11px] font-bold tracking-wider ${
                tag.isDraftTarget ? 'text-sky-300' : 'text-white/90'
              }`}
            >
              P{tag.position} {tag.name} · {tag.distanceM}M
            </span>
            <span
              className="mt-0.5 block h-1.5 w-1.5 rotate-45 border border-black/60"
              style={{ backgroundColor: tag.isDraftTarget ? '#38bdf8' : tag.color }}
              aria-hidden="true"
            />
          </div>
        ) : null
      )}

      {/* Subtle peripheral slipstream / supersonic speed vignette glow */}
      {(hud.isDrafting || hud.boostActive || hud.mach >= 0.98) && (
        <div
          className={`pointer-events-none fixed inset-0 transition-opacity duration-200 ${
            hud.isDrafting
              ? 'border-4 border-sky-400/25 shadow-[inset_0_0_95px_rgba(56,189,248,0.32)]'
              : 'shadow-[inset_0_0_110px_rgba(251,191,36,0.22)]'
          }`}
          aria-hidden="true"
        />
      )}

      {/* Countdown slam overlay (3, 2, 1) */}
      {hud.countdownActive && hud.countdownValue >= 1 && (
        <div
          key={`cd-${hud.countdownValue}`}
          className="animate-countdown-slam font-display hud-stroke absolute left-1/2 top-[38%] italic font-bold text-amber-300"
          style={{ fontSize: 'clamp(5.5rem, 15vw, 9.5rem)' }}
          aria-live="polite"
        >
          {hud.countdownValue}
        </div>
      )}

      {/* Transient event banner (GO!, OVERTAKE!, BOOST GATE, BARREL ROLL, FINAL LAP) */}
      {!hud.countdownActive && hud.bannerText && (
        <div
          key={`bn-${hud.bannerSeq}`}
          className={`animate-banner-pop font-display hud-stroke absolute left-1/2 whitespace-nowrap text-center text-3xl font-bold italic tracking-wider sm:text-5xl ${
            bannerVisible ? 'top-[22%]' : 'top-[17%]'
          } ${BANNER_COLOR_MAP[hud.bannerTone]}`}
          aria-live="polite"
        >
          {hud.bannerText}
        </div>
      )}

      {/* Celebrity Radio Callout Card (Yellow Ring -> Samay Raina, Blue Ring -> Amitabh Bachchan) */}
      {hud.callout && (
        <div
          key={`co-${hud.callout.id}`}
          data-testid="callout-card"
          className={`animate-callout-slide pointer-events-none absolute left-4 top-24 flex max-w-[270px] items-center gap-3 border-2 px-2.5 py-2 shadow-[0_12px_30px_rgba(0,0,0,0.45)] sm:bottom-6 sm:left-6 sm:top-auto sm:max-w-[330px] sm:gap-3.5 sm:px-3 sm:py-2.5 ${
            hud.callout.ringColor === 'gold'
              ? 'border-amber-400 bg-[#0d1421]/92'
              : 'border-sky-400 bg-[#081526]/92'
          }`}
          style={{
            clipPath: 'polygon(0 0, 100% 0, calc(100% - 10px) 100%, 0 100%)',
          }}
          aria-live="polite"
        >
          <div
            className={`relative h-14 w-14 shrink-0 overflow-hidden border-2 sm:h-16 sm:w-16 ${
              hud.callout.ringColor === 'gold' ? 'border-amber-300' : 'border-sky-300'
            }`}
          >
            <img
              src={hud.callout.photoSrc}
              alt={hud.callout.speaker}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="flex min-w-0 flex-col gap-0.5 pr-2">
            <div className="flex items-center gap-1.5">
              <span
                className={`font-display text-[10px] font-bold tracking-[0.2em] ${
                  hud.callout.ringColor === 'gold' ? 'text-amber-300' : 'text-sky-300'
                }`}
              >
                {hud.callout.speaker}
              </span>
              <span className="flex items-end gap-[2px]" aria-hidden="true">
                <span
                  className={`block h-2 w-[3px] animate-pulse ${
                    hud.callout.ringColor === 'gold' ? 'bg-amber-300' : 'bg-sky-300'
                  }`}
                />
                <span
                  className={`block h-3 w-[3px] animate-pulse ${
                    hud.callout.ringColor === 'gold' ? 'bg-amber-400' : 'bg-sky-400'
                  }`}
                />
                <span
                  className={`block h-1.5 w-[3px] animate-pulse ${
                    hud.callout.ringColor === 'gold' ? 'bg-amber-200' : 'bg-sky-200'
                  }`}
                />
              </span>
            </div>
            <p className="font-display hud-text-shadow text-base font-bold italic leading-tight text-white sm:text-lg">
              &ldquo;{hud.callout.line}&rdquo;
            </p>
          </div>
        </div>
      )}

      {/* Top-Left Cluster: Position, Lap, Timer & Live 4-Jet Standings Strip */}
      <div
        className={`absolute left-4 flex flex-col gap-2 sm:left-6 ${
          bannerVisible ? 'top-[62px] sm:top-[66px]' : 'top-4 sm:top-5'
        }`}
      >
        <div className="flex items-end gap-4">
          <div className="flex items-baseline">
            <span
              className="font-display hud-stroke tabular-nums italic font-bold leading-none text-amber-400"
              style={{ fontSize: 'clamp(2.8rem, 6vw, 4.2rem)' }}
              data-testid="hud-position"
            >
              {hud.position}
            </span>
            <span className="font-display hud-text-shadow ml-0.5 text-sm font-bold text-amber-200 sm:text-base">
              {ordinal(hud.position)}
            </span>
            <span className="font-display hud-text-shadow ml-1.5 text-sm font-semibold text-slate-200/80">
              /{hud.totalRacers}
            </span>
          </div>

          <div className="flex flex-col pb-1">
            <span className="font-display hud-text-shadow text-[10px] font-semibold tracking-[0.22em] text-slate-200/80">
              LAP
            </span>
            <span
              className="font-display hud-stroke tabular-nums text-2xl font-bold leading-none text-white sm:text-3xl"
              data-testid="hud-lap"
            >
              {hud.lap}
              <span className="text-base text-slate-300">/{hud.totalLaps}</span>
            </span>
          </div>

          <div className="hidden flex-col pb-1 sm:flex">
            <span
              className="font-display hud-text-shadow text-[10px] font-bold tracking-[0.22em]"
              style={{ color: hud.biomeAccentHex }}
              data-testid="hud-biome"
            >
              {hud.biomeName}
            </span>
            <span
              className="font-display hud-text-shadow tabular-nums text-xl font-bold leading-none text-white"
              data-testid="hud-time"
            >
              {formatRaceTime(hud.raceTime)}
            </span>
          </div>
        </div>

        {/* Compact live 4-jet order strip */}
        <div className="hidden flex-col gap-0.5 sm:flex" aria-label="Live race standings">
          {hud.standings.map((entry) => (
            <div
              key={entry.id}
              className={`flex w-52 items-center justify-between px-2 py-0.5 text-xs ${
                entry.isPlayer
                  ? 'bg-[#091426]/82 text-amber-200'
                  : 'bg-[#070f1d]/55 text-slate-200/90'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span className="font-display tabular-nums w-3 font-bold">{entry.position}</span>
                <span
                  className="inline-block h-2.5 w-1"
                  style={{ backgroundColor: entry.accentHex }}
                  aria-hidden="true"
                />
                <span className="font-display font-semibold tracking-wider">{entry.name}</span>
              </div>
              <span className="font-display tabular-nums text-[11px] text-slate-200">
                {entry.position === 1
                  ? formatRaceTime(entry.displayTime)
                  : `+${entry.gapSeconds.toFixed(2)}s`}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Top-Right Cluster: Utility Buttons + Live Circuit Minimap */}
      <div
        className={`absolute right-4 flex flex-col items-end gap-2.5 sm:right-6 ${
          bannerVisible ? 'top-[62px] sm:top-[66px]' : 'top-4 sm:top-5'
        }`}
      >
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            aria-label={`Switch camera mode (${hud.cameraMode})`}
            className="font-display flex h-10 items-center gap-1.5 border border-white/25 bg-[#091220]/74 px-2.5 text-xs font-bold tracking-wider text-white transition-colors hover:border-amber-300 hover:text-amber-300 cursor-pointer"
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{hud.cameraMode}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            className="flex h-10 w-10 items-center justify-center border border-white/25 bg-[#091220]/74 text-white transition-colors hover:border-amber-300 hover:text-amber-300 cursor-pointer"
          >
            {hud.muted ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            aria-label="Restart race"
            className="flex h-10 w-10 items-center justify-center border border-white/25 bg-[#091220]/74 text-white transition-colors hover:border-amber-300 hover:text-amber-300 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause race"
            className="flex h-10 w-10 items-center justify-center border border-white/25 bg-[#091220]/74 text-white transition-colors hover:border-amber-300 hover:text-amber-300 cursor-pointer"
          >
            <Pause className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Live 3D Circuit Minimap showing all 4 jets */}
        <div className="hidden flex-col items-end gap-1 sm:flex">
          <div
            className="h-28 w-28 border border-white/20 bg-[#07111f]/68 p-1.5 md:h-32 md:w-32"
            aria-label="Circuit minimap"
          >
            <svg viewBox="0 0 100 100" className="h-full w-full">
              <path d={minimapPath} fill="none" stroke="rgba(148,163,184,0.35)" strokeWidth="5.5" strokeLinejoin="round" />
              <path d={minimapPath} fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth="1.6" strokeLinejoin="round" />
              <circle
                cx={hud.startLinePoint.x * 100}
                cy={hud.startLinePoint.y * 100}
                r="2.8"
                fill="#fbbf24"
                stroke="#07111f"
                strokeWidth="1"
              />
              {hud.minimapJets.map((jet) => (
                <g key={jet.id} transform={`translate(${jet.x * 100}, ${jet.y * 100})`}>
                  <circle
                    r={jet.isPlayer ? 4.4 : 3.1}
                    fill={jet.color}
                    stroke={jet.isPlayer ? '#ffffff' : '#07111f'}
                    strokeWidth={jet.isPlayer ? 1.5 : 0.9}
                  />
                </g>
              ))}
            </svg>
          </div>
          <span
            className="font-display hud-text-shadow max-w-36 truncate text-right text-[10px] font-bold tracking-[0.16em] text-amber-200/90"
            data-testid="hud-track-name"
          >
            {hud.trackName}
          </span>
        </div>
      </div>

      {/* Bottom-Right Cluster: Hero Speedometer, Mach, Afterburner Boost Bar & Roll Readiness */}
      <div className="absolute bottom-5 right-4 flex flex-col items-end gap-1.5 sm:bottom-6 sm:right-6">
        <div className="flex items-baseline gap-2.5">
          {hud.isDrafting && (
            <span className="font-display flex items-center gap-1 text-xs font-bold tracking-[0.18em] text-sky-300 hud-text-shadow">
              <Wind className="h-3.5 w-3.5" aria-hidden="true" />
              DRAFT
            </span>
          )}
          <span
            className={`font-display tabular-nums hud-text-shadow text-xs font-bold tracking-[0.18em] sm:text-sm ${
              hud.mach >= 1 ? 'text-sky-300' : 'text-amber-200/90'
            }`}
          >
            MACH {machStr}
          </span>
        </div>

        <div className="flex items-baseline gap-1.5">
          <span
            className={`font-display hud-stroke tabular-nums italic font-bold leading-none ${
              hud.boostActive ? 'text-sky-300' : 'text-white'
            }`}
            style={{ fontSize: 'clamp(2.4rem, 5.2vw, 3.8rem)' }}
            data-testid="hud-speed"
          >
            {hud.speedKmh}
          </span>
          <span className="font-display hud-text-shadow text-xs font-semibold tracking-[0.18em] text-slate-200">
            KM/H
          </span>
        </div>

        {/* Afterburner Boost Bar with delayed trailing ghost drain */}
        <div className="flex flex-col items-end gap-1">
          <div className="relative h-3 w-44 overflow-hidden border border-white/30 bg-[#07111f]/78 sm:w-56">
            <div
              className="absolute inset-y-0 left-0 bg-amber-200/45 transition-all duration-150"
              style={{ width: `${ghostPct}%` }}
            />
            <div
              className={`absolute inset-y-0 left-0 transition-transform duration-75 ${
                hud.boostActive ? 'bg-sky-400' : 'bg-amber-400'
              }`}
              style={{
                width: '100%',
                transformOrigin: 'left center',
                transform: `scaleX(${boostPct / 100})`,
              }}
            />
          </div>
          <div className="font-display hud-text-shadow flex w-full items-center justify-between gap-2 text-[10px] font-bold tracking-[0.18em] text-slate-200/90">
            <span>{hud.boostActive ? 'AFTERBURNER' : <><span className="hidden sm:inline">BOOST [SPACE]</span><span className="sm:hidden">BOOST</span></>}</span>
            <span className={hud.barrelRollReady ? 'text-emerald-300' : 'text-slate-400'}>
              {hud.barrelRollReady ? <><span className="hidden sm:inline">ROLL [Q/E]</span><span className="sm:hidden">ROLL READY</span></> : 'RECHARGING'}
            </span>
          </div>
        </div>
      </div>

      {/* Multi-touch mobile / tablet thumb controls (visible on coarse pointers & narrow screens) */}
      <div className="pointer-events-auto absolute bottom-5 left-4 flex items-center gap-3 md:hidden">
        <div
          onPointerDown={handleSteerDown}
          onPointerMove={handleSteerMove}
          onPointerUp={handleSteerUp}
          onPointerCancel={handleSteerUp}
          className="relative flex h-24 w-24 touch-none items-center justify-center rounded-full border-2 border-white/30 bg-[#07111f]/55"
          aria-label="Touch steering pad"
        >
          <div
            className="h-9 w-9 rounded-full border border-amber-300 bg-amber-400/80 shadow-[0_0_12px_rgba(245,158,11,0.5)]"
            style={{ transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)` }}
          />
        </div>
      </div>

      <div className="pointer-events-auto absolute bottom-32 right-4 flex items-center gap-2 md:hidden">
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            onTriggerRoll(-1);
          }}
          aria-label="Barrel roll left"
          className="font-display flex h-12 w-12 touch-none items-center justify-center border border-white/30 bg-[#07111f]/75 text-xs font-bold text-white active:bg-amber-400 active:text-slate-950"
        >
          RL
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            onTriggerRoll(1);
          }}
          aria-label="Barrel roll right"
          className="font-display flex h-12 w-12 touch-none items-center justify-center border border-white/30 bg-[#07111f]/75 text-xs font-bold text-white active:bg-amber-400 active:text-slate-950"
        >
          RR
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onTouchBrake(true);
          }}
          onPointerUp={() => onTouchBrake(false)}
          onPointerCancel={() => onTouchBrake(false)}
          aria-label="Hold airbrake"
          className="font-display flex h-12 w-14 touch-none items-center justify-center border border-white/30 bg-[#07111f]/75 text-xs font-bold text-rose-200 active:bg-rose-500 active:text-white"
        >
          BRK
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onTouchBoost(true);
          }}
          onPointerUp={() => onTouchBoost(false)}
          onPointerCancel={() => onTouchBoost(false)}
          aria-label="Hold afterburner boost"
          className="font-display flex h-14 w-16 touch-none flex-col items-center justify-center border-2 border-amber-300 bg-amber-500/85 text-xs font-bold text-[#08101d] active:bg-sky-400"
        >
          <Flame className="h-4 w-4" aria-hidden="true" />
          <span>BOOST</span>
        </button>
      </div>
    </div>
  );
}
