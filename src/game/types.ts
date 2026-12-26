export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type CameraMode = 'TAIL' | 'WIDE' | 'COCKPIT';

export type LiveryId = 'apex_gold' | 'storm_cobalt' | 'crimson_fury' | 'arctic_ghost';

export interface LiveryPreset {
  id: LiveryId;
  name: string;
  callsign: string;
  tailNumber: string;
  bodyHex: string;
  secondaryHex: string;
  accentHex: string;
  stripeHex: string;
  canopyTintHex: string;
  afterburnerCoreHex: string;
  afterburnerOuterHex: string;
  trailHex: string;
  swatchHex: string;
}

export const LIVERY_PRESETS: LiveryPreset[] = [
  {
    id: 'apex_gold',
    name: 'APEX GOLD',
    callsign: 'APEX',
    tailNumber: '01',
    bodyHex: '#1f2937',
    secondaryHex: '#0f172a',
    accentHex: '#f59e0b',
    stripeHex: '#fbbf24',
    canopyTintHex: '#f59e0b',
    afterburnerCoreHex: '#fef3c7',
    afterburnerOuterHex: '#f97316',
    trailHex: '#fbbf24',
    swatchHex: '#f59e0b',
  },
  {
    id: 'storm_cobalt',
    name: 'STORM COBALT',
    callsign: 'VIPER',
    tailNumber: '07',
    bodyHex: '#1e3a5f',
    secondaryHex: '#0f1f38',
    accentHex: '#06b6d4',
    stripeHex: '#38bdf8',
    canopyTintHex: '#38bdf8',
    afterburnerCoreHex: '#e0f2fe',
    afterburnerOuterHex: '#0284c7',
    trailHex: '#38bdf8',
    swatchHex: '#06b6d4',
  },
  {
    id: 'crimson_fury',
    name: 'CRIMSON FURY',
    callsign: 'NOVA',
    tailNumber: '04',
    bodyHex: '#3b151a',
    secondaryHex: '#1c0c0f',
    accentHex: '#ef4444',
    stripeHex: '#fb7185',
    canopyTintHex: '#fca5a5',
    afterburnerCoreHex: '#fee2e2',
    afterburnerOuterHex: '#ea580c',
    trailHex: '#f43f5e',
    swatchHex: '#ef4444',
  },
  {
    id: 'arctic_ghost',
    name: 'ARCTIC GHOST',
    callsign: 'KRAKEN',
    tailNumber: '12',
    bodyHex: '#cbd5e1',
    secondaryHex: '#475569',
    accentHex: '#10b981',
    stripeHex: '#0ea5e9',
    canopyTintHex: '#0f172a',
    afterburnerCoreHex: '#ecfdf5',
    afterburnerOuterHex: '#0ea5e9',
    trailHex: '#34d399',
    swatchHex: '#e2e8f0',
  },
];

export type AiStyle = 'apex' | 'drafter' | 'charger';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TrackFrame {
  s: number; // distance along track [0, totalLength)
  t: number; // normalized [0, 1)
  pos: Vec3;
  tangent: Vec3;
  right: Vec3;
  up: Vec3;
  curvature: number; // signed horizontal curvature for banking & AI anticipation
  sectorIndex: number;
}

export interface TrackGate {
  id: number;
  s: number;
  t: number;
  offsetX: number; // lateral offset inside corridor
  offsetY: number; // vertical offset inside corridor
  radius: number;
  kind: 'start' | 'boost' | 'checkpoint';
  sectorIndex: number;
}

export interface RacerState {
  id: string;
  name: string;
  tailNumber: string;
  isPlayer: boolean;
  mpSlot?: number;
  isRemoteHuman?: boolean;
  liveryId: LiveryId;
  accentHex: string;
  aiStyle?: AiStyle;
  aiPreferredOffsetX: number;
  aiPreferredOffsetY: number;
  aiDecisionTimer: number;
  aiSpeedBias: number;

  // Spline-relative coordinates
  s: number; // unwrapped total distance in current lap [0, totalLength)
  lap: number; // 1..totalLaps (or totalLaps + 1 when finished)
  totalProgress: number; // continuous meters raced from start line
  offsetX: number; // lateral offset from spline centerline
  offsetY: number; // vertical offset from spline centerline
  velX: number;
  velY: number;
  speed: number; // m/s along spline
  targetSpeed: number;

  // Attitude & animations
  bankAngle: number; // visual roll in radians
  pitchAngle: number; // visual pitch in radians
  rollInputSmooth: number; // aileron deflection [-1..1]
  pitchInputSmooth: number; // stabilator deflection [-1..1]
  yawInputSmooth: number; // rudder deflection [-1..1]
  barrelRollTimer: number; // >0 while executing snap barrel roll
  barrelRollDir: number; // -1 or +1
  barrelRollAngle: number; // accumulated visual roll
  barrelRollCooldown: number;
  afterburner: number; // [0..1]
  vaporCone: number; // [0..1] transonic condensation cone visibility
  hitFlash: number; // [0..1] brief glow on gate hit / overtake / bump

  // Boost & drafting
  boostEnergy: number; // [0..100]
  boostActive: boolean;
  airbrakeActive: boolean;
  boostBurstTimer: number; // from boost gate or barrel roll
  slipstreamCharge: number; // [0..1] drafting behind rival
  isDrafting: boolean;
  draftTargetId: string | null;

  // Race telemetry
  position: number; // 1..4
  finished: boolean;
  finishTime: number;
  lapStartTime: number;
  bestLapTime: number;
  lastLapTime: number;
  lapTimes: number[];
  gatesHit: number;
  boostGatesHit: number;
  barrelRolls: number;
  overtakes: number;
  maxSpeedKmh: number;
  lastGatePassedId: number;
  gateStreak: number;

  // World-space cached transform for rendering
  worldPos: Vec3;
  worldForward: Vec3;
  worldUp: Vec3;
  worldRight: Vec3;
}

export interface RaceInput {
  steerX: number; // -1 (left) to +1 (right)
  steerY: number; // -1 (down) to +1 (up)
  boost: boolean;
  brake: boolean;
  rollLeft: boolean; // edge-triggered or held with cooldown
  rollRight: boolean;
}

export type RaceEventType =
  | 'countdown_tick'
  | 'race_go'
  | 'boost_gate'
  | 'checkpoint_gate'
  | 'barrel_roll'
  | 'sonic_boom'
  | 'overtake'
  | 'passed'
  | 'slipstream_lock'
  | 'lap_complete'
  | 'final_lap'
  | 'race_finish'
  | 'jet_bump';

export interface RaceEvent {
  type: RaceEventType;
  label?: string;
  value?: number;
  racerId?: string;
  intensity?: number;
}

export interface MinimapJetPoint {
  id: string;
  x: number; // normalized [0..1]
  y: number; // normalized [0..1]
  color: string;
  isPlayer: boolean;
  heading: number;
  position: number;
}

export interface ProjectedRivalTag {
  id: string;
  name: string;
  position: number;
  distanceM: number;
  screenX: number; // 0..100 %
  screenY: number; // 0..100 %
  color: string;
  visible: boolean;
  isDraftTarget: boolean;
}

export interface StandingEntry {
  id: string;
  name: string;
  tailNumber: string;
  isPlayer: boolean;
  position: number;
  finishTime: number;
  displayTime: number; // Real elapsed/finish/projected time used for strict timing-wise rank
  bestLapTime: number;
  gapSeconds: number;
  accentHex: string;
  liveryId: LiveryId;
  finished: boolean;
}

export type BiomeId = 'harbor' | 'forest' | 'desert' | 'volcano';

export interface CalloutCard {
  id: number;
  speaker: string;
  line: string;
  ringColor: 'gold' | 'cyan';
  photoSrc: string;
}

export interface HudSnapshot {
  phase: GamePhase;
  countdownValue: number; // 3, 2, 1, 0 (GO)
  countdownActive: boolean;
  position: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  raceTime: number;
  sectorName: string;
  biomeId: BiomeId;
  biomeName: string;
  biomeAccentHex: string;
  speedKmh: number;
  mach: number;
  boostEnergy: number;
  boostActive: boolean;
  isDrafting: boolean;
  slipstreamCharge: number;
  barrelRollReady: boolean;
  barrelRollCooldownRatio: number; // 0 ready, 1 cooling
  gatesHit: number;
  overtakes: number;
  gateStreak: number;
  cameraMode: CameraMode;
  muted: boolean;
  standings: StandingEntry[];
  minimapJets: MinimapJetPoint[];
  trackName: string;
  trackSeed: number;
  minimapPoints: Array<{ x: number; y: number }>;
  startLinePoint: { x: number; y: number };
  rivalTags: ProjectedRivalTag[];
  bannerText: string | null;
  bannerTone: 'gold' | 'cyan' | 'emerald' | 'red';
  bannerSeq: number;
  callout: CalloutCard | null;
  bestRaceTime: number | null;
  isNewRecord: boolean;
  playerBestLap: number;
  playerBarrelRolls: number;
}

export interface RaceFinishStats {
  position: number;
  finishTime: number;
  bestLapTime: number;
  gatesHit: number;
  boostGatesHit: number;
  barrelRolls: number;
  overtakes: number;
  maxSpeedKmh: number;
  isNewRecord: boolean;
  standings: StandingEntry[];
}

export function getLiveryPreset(id: LiveryId): LiveryPreset {
  return LIVERY_PRESETS.find((l) => l.id === id) ?? LIVERY_PRESETS[0];
}
