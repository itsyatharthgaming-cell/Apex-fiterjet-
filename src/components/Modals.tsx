import { Play, RotateCcw, Home, Trophy } from 'lucide-react';
import { formatRaceTime } from '../game/raceSim';
import type { RaceFinishStats } from '../game/types';

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export function PauseModal({ onResume, onRestart, onTitle }: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060c18]/72 p-4">
      <div
        className="flex w-full max-w-sm flex-col gap-5 border border-amber-300/45 bg-[#0a1322]/96 p-7 shadow-[0_24px_60px_rgba(0,0,0,0.6)]"
        role="dialog"
        aria-modal="true"
        aria-label="Race paused"
      >
        <div className="text-center">
          <div className="font-display text-xs font-semibold tracking-[0.28em] text-amber-300">
            MACH FOUR
          </div>
          <h2 className="font-display mt-1 text-4xl font-bold italic tracking-wide text-white">
            PAUSED
          </h2>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="font-display flex w-full items-center justify-center gap-2.5 bg-amber-400 px-6 py-3 text-lg font-bold italic tracking-wider text-[#08101d] hover:bg-amber-300 cursor-pointer"
          >
            <Play className="h-5 w-5 fill-[#08101d]" aria-hidden="true" />
            <span>RESUME</span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            className="font-display flex w-full items-center justify-center gap-2 border border-white/25 bg-white/8 px-6 py-3 text-sm font-bold tracking-[0.16em] text-white hover:border-amber-300 hover:text-amber-300 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>RESTART RACE</span>
          </button>

          <button
            type="button"
            onClick={onTitle}
            className="font-display flex w-full items-center justify-center gap-2 border border-white/15 bg-transparent px-6 py-2.5 text-sm font-semibold tracking-[0.16em] text-slate-300 hover:border-white/40 hover:text-white cursor-pointer"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>TITLE</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface FinishModalProps {
  stats: RaceFinishStats;
  onRaceAgain: () => void;
  onTitle: () => void;
}

export function FinishModal({ stats, onRaceAgain, onTitle }: FinishModalProps) {
  const isVictory = stats.position === 1;
  const ordinal = (n: number) => (n === 1 ? '1ST' : n === 2 ? '2ND' : n === 3 ? '3RD' : `${n}TH`);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060c18]/76 p-4">
      <div
        className="flex w-full max-w-lg flex-col gap-5 border border-amber-300/50 bg-[#091220]/96 p-6 shadow-[0_24px_70px_rgba(0,0,0,0.68)] sm:p-8"
        role="dialog"
        aria-modal="true"
        aria-label="Race finish results"
      >
        <div className="flex items-start justify-between border-b border-white/15 pb-4">
          <div>
            <div className="font-display flex items-center gap-2 text-xs font-semibold tracking-[0.24em] text-amber-300">
              {isVictory && <Trophy className="h-4 w-4" aria-hidden="true" />}
              <span>{isVictory ? 'GRAND PRIX WINNER' : 'RACE COMPLETE'}</span>
              {stats.isNewRecord && <span className="text-emerald-300">· NEW RECORD</span>}
            </div>
            <h2 className="font-display mt-1 text-4xl font-bold italic tracking-wide text-white sm:text-5xl">
              {ordinal(stats.position)} PLACE
            </h2>
          </div>

          <div className="text-right">
            <div className="font-display text-[11px] font-semibold tracking-[0.2em] text-slate-400">
              TOTAL TIME
            </div>
            <div className="font-display tabular-nums text-2xl font-bold text-amber-300 sm:text-3xl">
              {formatRaceTime(stats.finishTime)}
            </div>
          </div>
        </div>

        {/* 4-Jet Podium Standings Table */}
        <div className="flex flex-col gap-1.5" aria-label="Final standings">
          {stats.standings.map((entry) => (
            <div
              key={entry.id}
              className={`flex items-center justify-between px-3 py-2 text-sm ${
                entry.isPlayer
                  ? 'border border-amber-300/55 bg-amber-400/15 text-white'
                  : 'border border-white/10 bg-white/5 text-slate-200'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="font-display tabular-nums w-6 text-lg font-bold italic text-amber-300">
                  {entry.position}
                </span>
                <span
                  className="inline-block h-4 w-1.5"
                  style={{ backgroundColor: entry.accentHex }}
                  aria-hidden="true"
                />
                <span className="font-display font-bold tracking-wider">{entry.name}</span>
                {entry.isPlayer && (
                  <span className="font-display text-[11px] font-semibold tracking-[0.18em] text-amber-300">
                    YOU
                  </span>
                )}
              </div>
              <span className="font-display tabular-nums flex items-center gap-2 text-xs font-semibold text-slate-200">
                <span>{formatRaceTime(entry.displayTime)}</span>
                {entry.position > 1 && (
                  <span className="text-[11px] text-slate-400">
                    +{entry.gapSeconds.toFixed(2)}s
                  </span>
                )}
              </span>
            </div>
          ))}
        </div>

        {/* Compact mastery telemetry row */}
        <div className="grid grid-cols-3 gap-2 border-y border-white/10 py-3 text-center">
          <div>
            <div className="font-display text-[10px] font-semibold tracking-[0.2em] text-slate-400">
              BEST LAP
            </div>
            <div className="font-display tabular-nums mt-0.5 text-base font-bold text-white">
              {formatRaceTime(stats.bestLapTime)}
            </div>
          </div>
          <div>
            <div className="font-display text-[10px] font-semibold tracking-[0.2em] text-slate-400">
              TOP SPEED
            </div>
            <div className="font-display tabular-nums mt-0.5 text-base font-bold text-sky-300">
              {stats.maxSpeedKmh} <span className="text-[11px] text-slate-300">KM/H</span>
            </div>
          </div>
          <div>
            <div className="font-display text-[10px] font-semibold tracking-[0.2em] text-slate-400">
              GATES / ROLLS
            </div>
            <div className="font-display tabular-nums mt-0.5 text-base font-bold text-amber-300">
              {stats.gatesHit} / {stats.barrelRolls}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onRaceAgain}
            className="font-display flex flex-1 items-center justify-center gap-2 bg-amber-400 px-6 py-3.5 text-lg font-bold italic tracking-wider text-[#08101d] hover:bg-amber-300 cursor-pointer"
          >
            <RotateCcw className="h-5 w-5" aria-hidden="true" />
            <span>RACE AGAIN</span>
          </button>

          <button
            type="button"
            onClick={onTitle}
            className="font-display flex items-center justify-center gap-2 border border-white/25 bg-white/6 px-5 py-3.5 text-sm font-bold tracking-[0.16em] text-slate-200 hover:border-white/60 hover:text-white cursor-pointer"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>TITLE</span>
          </button>
        </div>
      </div>
    </div>
  );
}
