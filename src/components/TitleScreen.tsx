import { Volume2, VolumeX, Play, Users } from 'lucide-react';
import { formatRaceTime } from '../game/raceSim';
import { LIVERY_PRESETS, type LiveryId } from '../game/types';

interface TitleScreenProps {
  selectedLivery: LiveryId;
  bestRaceTime: number | null;
  muted: boolean;
  onSelectLivery: (id: LiveryId) => void;
  onStart: () => void;
  onOpenMultiplayer: () => void;
  onToggleMute: () => void;
  bannerVisible?: boolean;
}

export function TitleScreen({
  selectedLivery,
  bestRaceTime,
  muted,
  onSelectLivery,
  onStart,
  onOpenMultiplayer,
  onToggleMute,
  bannerVisible = false,
}: TitleScreenProps) {
  const activePreset = LIVERY_PRESETS.find((l) => l.id === selectedLivery) ?? LIVERY_PRESETS[0];

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-20 flex flex-col justify-between px-5 pb-5 sm:px-8 sm:pb-8 md:px-11 md:pb-11 ${
        bannerVisible ? 'pt-[64px] sm:pt-[72px] md:pt-[78px]' : 'pt-5 sm:pt-8 md:pt-11'
      }`}
    >
      {/* Top row: custom SVG title lockup over calm upper-left sky + mute button right */}
      <div className="flex items-start justify-between gap-4">
        <div className="max-w-lg">
          {/* Bespoke inline SVG emblem + wordmark lockup */}
          <svg
            viewBox="0 0 460 124"
            className="h-auto w-[280px] sm:w-[370px] md:w-[430px]"
            role="img"
            aria-label="MACH FOUR — 4-Jet Fighter Racing"
          >
            <defs>
              <linearGradient id="mfGold" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#fef3c7" />
                <stop offset="50%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#ea580c" />
              </linearGradient>
            </defs>
            {/* Dynamic delta-jet silhouette slash */}
            <path
              d="M6 22 L76 4 L52 34 L104 42 L48 52 L60 72 L16 54 Z"
              fill="#f59e0b"
              stroke="#08101c"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <path
              d="M28 29 L62 17 L48 34 L76 40 L44 45 Z"
              fill="#fef3c7"
              opacity="0.92"
            />
            {/* Secondary speed chevrons */}
            <polygon points="88,18 112,18 100,30 76,30" fill="#38bdf8" stroke="#08101c" strokeWidth="2" />
            <polygon points="118,18 134,18 122,30 106,30" fill="#f8fafc" stroke="#08101c" strokeWidth="2" />

            {/* Wordmark */}
            <text
              x="108"
              y="76"
              fill="#f8fafc"
              stroke="#07101d"
              strokeWidth="9"
              paintOrder="stroke fill"
              fontFamily="Chakra Petch, sans-serif"
              fontStyle="italic"
              fontWeight="700"
              fontSize="66"
              letterSpacing="1"
            >
              MACH
            </text>
            <text
              x="298"
              y="76"
              fill="url(#mfGold)"
              stroke="#07101d"
              strokeWidth="9"
              paintOrder="stroke fill"
              fontFamily="Chakra Petch, sans-serif"
              fontStyle="italic"
              fontWeight="700"
              fontSize="66"
              letterSpacing="1"
            >
              4
            </text>
            <rect x="108" y="88" width="232" height="5" fill="#f59e0b" />
            <text
              x="108"
              y="112"
              fill="#fef3c7"
              stroke="#07101d"
              strokeWidth="4"
              paintOrder="stroke fill"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="600"
              fontSize="16"
              letterSpacing="5.5"
            >
              GRAND PRIX SKY CIRCUIT
            </text>
          </svg>

          {/* Primary launch controls & live jet livery selector */}
          <div className="pointer-events-auto mt-5 flex flex-col items-start gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                data-start="true"
                onClick={onStart}
                className="font-display group flex items-center gap-3 bg-[#f59e0b] px-9 py-3.5 text-xl font-bold italic tracking-wider text-[#08101d] shadow-[0_10px_30px_rgba(245,158,11,0.45)] transition-transform duration-150 hover:scale-[1.03] hover:bg-[#fbbf24] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#fef3c7] cursor-pointer"
                style={{ clipPath: 'polygon(10px 0, 100% 0, calc(100% - 10px) 100%, 0 100%)' }}
              >
                <Play className="h-5 w-5 fill-[#08101d]" aria-hidden="true" />
                <span>RACE</span>
              </button>

              <button
                type="button"
                data-testid="open-multiplayer-btn"
                onClick={onOpenMultiplayer}
                className="font-display flex items-center gap-2 border border-sky-400/75 bg-[#071426]/86 px-5 py-3.5 text-sm font-bold tracking-[0.14em] text-sky-200 transition-colors hover:border-sky-300 hover:bg-sky-500/25 hover:text-white cursor-pointer"
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                <span>PLAY WITH FRIENDS</span>
              </button>

              {bestRaceTime !== null && (
                <div className="hud-text-shadow flex flex-col">
                  <span className="font-display text-[11px] font-semibold tracking-[0.22em] text-amber-200/90">
                    BEST TIME
                  </span>
                  <span className="font-display tabular-nums text-xl font-bold text-white">
                    {formatRaceTime(bestRaceTime)}
                  </span>
                </div>
              )}
            </div>

            {/* Livery swatch selector directly updates the live 3D hero jet */}
            <div className="flex flex-col items-start gap-1.5">
              <div className="inline-flex items-center gap-2 border border-white/20 bg-[#07101d]/76 px-2.5 py-1 text-xs font-semibold tracking-[0.18em] text-slate-100">
                <span>JET LIVERY</span>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300">{activePreset.name}</span>
              </div>
              <div className="flex items-center gap-2.5" role="group" aria-label="Choose jet livery">
                {LIVERY_PRESETS.map((preset) => {
                  const isActive = preset.id === selectedLivery;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectLivery(preset.id)}
                      aria-label={`Select ${preset.name} livery`}
                      aria-pressed={isActive}
                      className={`font-display flex h-11 min-w-[44px] items-center justify-center gap-1.5 border px-3 text-xs font-bold tracking-wider transition-transform duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 ${
                        isActive
                          ? 'scale-105 border-amber-300 bg-[#0a1322]/90 text-white shadow-[0_0_16px_rgba(245,158,11,0.35)]'
                          : 'border-white/30 bg-[#0a1322]/62 text-slate-200 hover:border-white/70 hover:bg-[#0a1322]/80'
                      }`}
                    >
                      <span
                        className="inline-block h-3.5 w-3.5 border border-black/40"
                        style={{ backgroundColor: preset.swatchHex }}
                        aria-hidden="true"
                      />
                      <span className="hidden sm:inline">{preset.callsign}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Top-right mute utility button */}
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="pointer-events-auto flex h-11 w-11 items-center justify-center border border-white/25 bg-[#0a1322]/72 text-white transition-colors hover:border-amber-300 hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 cursor-pointer"
        >
          {muted ? <VolumeX className="h-5 w-5" aria-hidden="true" /> : <Volume2 className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>

      {/* Subtle bottom contrast scrim + flat borderless control hint */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 h-24"
        style={{ background: 'linear-gradient(to top, rgba(6, 12, 24, 0.72), transparent)' }}
        aria-hidden="true"
      />
      <div className="relative z-10 hud-text-shadow flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs font-medium tracking-[0.14em] text-amber-50/95 sm:text-sm">
        <span>WASD / ARROWS Steer</span>
        <span aria-hidden="true">·</span>
        <span>SPACE Boost</span>
        <span aria-hidden="true">·</span>
        <span>SHIFT Brake</span>
        <span aria-hidden="true">·</span>
        <span>Q / E Barrel Roll</span>
        <span aria-hidden="true">·</span>
        <span>C Camera</span>
        <span aria-hidden="true">·</span>
        <span>P Pause</span>
      </div>
    </div>
  );
}
