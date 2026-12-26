import {
  CIRCUIT_TRACK,
  SECTOR_NAMES,
  TRACK_HALF_HEIGHT,
  TRACK_HALF_WIDTH,
  type CircuitTrack,
} from './track';
import {
  getLiveryPreset,
  LIVERY_PRESETS,
  type AiStyle,
  type GamePhase,
  type LiveryId,
  type RaceEvent,
  type RaceFinishStats,
  type RaceInput,
  type RacerState,
  type StandingEntry,
} from './types';

export const TOTAL_LAPS = 3;
export const BASE_CRUISE_SPEED = 205; // m/s (~738 km/h arcade base)
export const MAX_BOOST_SPEED = 318; // m/s (~1145 km/h supersonic Mach 0.94 -> boosts over Mach 1.1 with gates!)
export const AIRBRAKE_SPEED = 148;
export const BOOST_GATE_BONUS_SPEED = 66;
export const BARREL_ROLL_DURATION = 0.56;
export const BARREL_ROLL_COOLDOWN = 1.65;
export const COUNTDOWN_DURATION = 3.0;

const RIVAL_ROSTER: Array<{
  id: string;
  name: string;
  tailNumber: string;
  style: AiStyle;
  preferredLivery: LiveryId;
  speedBias: number;
}> = [
  { id: 'rival_1', name: 'VIPER', tailNumber: '07', style: 'apex', preferredLivery: 'storm_cobalt', speedBias: 1.015 },
  { id: 'rival_2', name: 'NOVA', tailNumber: '04', style: 'drafter', preferredLivery: 'crimson_fury', speedBias: 1.0 },
  { id: 'rival_3', name: 'KRAKEN', tailNumber: '12', style: 'charger', preferredLivery: 'arctic_ghost', speedBias: 0.985 },
];

export interface RaceSimState {
  phase: GamePhase;
  raceTime: number;
  countdownTimer: number; // counts down from 3.0 to 0
  lastCountdownInt: number;
  hitstopTimer: number;
  racers: RacerState[];
  playerLivery: LiveryId;
  prevPlayerPosition: number;
  sonicBoomFired: boolean;
  finishSnapshot: RaceFinishStats | null;
  pendingEvents: RaceEvent[];
  lapBannerShown: Record<number, boolean>;
  timeElapsedTitle: number;
  track: CircuitTrack;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function pickRivalLiveries(playerLivery: LiveryId): LiveryId[] {
  const remaining = LIVERY_PRESETS.map((p) => p.id).filter((id) => id !== playerLivery);
  return remaining;
}

export function createRaceSim(playerLivery: LiveryId = 'apex_gold', track: CircuitTrack = CIRCUIT_TRACK): RaceSimState {
  const sim: RaceSimState = {
    phase: 'title',
    raceTime: 0,
    countdownTimer: COUNTDOWN_DURATION,
    lastCountdownInt: 4,
    hitstopTimer: 0,
    racers: [],
    playerLivery,
    prevPlayerPosition: 4,
    sonicBoomFired: false,
    finishSnapshot: null,
    pendingEvents: [],
    lapBannerShown: {},
    timeElapsedTitle: 0,
    track,
  };
  resetRace(sim, 'title', playerLivery);
  return sim;
}

export function resetRace(sim: RaceSimState, nextPhase: GamePhase, playerLivery?: LiveryId): void {
  if (playerLivery) sim.playerLivery = playerLivery;
  sim.phase = nextPhase;
  sim.raceTime = 0;
  sim.countdownTimer = nextPhase === 'playing' ? COUNTDOWN_DURATION : 0;
  sim.lastCountdownInt = 4;
  sim.hitstopTimer = 0;
  sim.sonicBoomFired = false;
  sim.finishSnapshot = null;
  sim.pendingEvents = [];
  sim.lapBannerShown = {};

  const playerPreset = getLiveryPreset(sim.playerLivery);
  const rivalLiveries = pickRivalLiveries(sim.playerLivery);
  const totalLen = sim.track.totalLength;

  // Staggered diamond starting grid right at the start/finish gantry for clean launch sightlines.
  // Player starts P4 slightly behind and to the left so all 3 rivals gleam ahead!
  const gridSlots = [
    { ox: -11, oy: 4, sOffset: 38 }, // P1
    { ox: 12, oy: -2, sOffset: 24 }, // P2
    { ox: 16, oy: 5, sOffset: 10 }, // P3
    { ox: -10, oy: -2, sOffset: -12 }, // P4 (Player)
  ];

  const racers: RacerState[] = [];

  RIVAL_ROSTER.forEach((cfg, idx) => {
    const liveryId = rivalLiveries[idx] ?? cfg.preferredLivery;
    const preset = getLiveryPreset(liveryId);
    const slot = gridSlots[idx];
    const startS = sim.track.wrapS(slot.sOffset);
    racers.push({
      id: cfg.id,
      name: cfg.name,
      tailNumber: cfg.tailNumber,
      isPlayer: false,
      liveryId,
      accentHex: preset.accentHex,
      aiStyle: cfg.style,
      aiPreferredOffsetX: slot.ox,
      aiPreferredOffsetY: slot.oy,
      aiDecisionTimer: 0.4 + idx * 0.35,
      aiSpeedBias: cfg.speedBias,
      s: startS,
      lap: 1,
      totalProgress: slot.sOffset,
      offsetX: slot.ox,
      offsetY: slot.oy,
      velX: 0,
      velY: 0,
      speed: nextPhase === 'title' ? 165 : 0,
      targetSpeed: BASE_CRUISE_SPEED * cfg.speedBias,
      bankAngle: 0,
      pitchAngle: 0,
      rollInputSmooth: 0,
      pitchInputSmooth: 0,
      yawInputSmooth: 0,
      barrelRollTimer: 0,
      barrelRollDir: 1,
      barrelRollAngle: 0,
      barrelRollCooldown: 0,
      afterburner: nextPhase === 'title' ? 0.55 : 0.28,
      vaporCone: 0,
      hitFlash: 0,
      boostEnergy: 65,
      boostActive: false,
      airbrakeActive: false,
      boostBurstTimer: 0,
      slipstreamCharge: 0,
      isDrafting: false,
      draftTargetId: null,
      position: idx + 1,
      finished: false,
      finishTime: 0,
      lapStartTime: 0,
      bestLapTime: 0,
      lastLapTime: 0,
      lapTimes: [],
      gatesHit: 0,
      boostGatesHit: 0,
      barrelRolls: 0,
      overtakes: 0,
      maxSpeedKmh: 0,
      lastGatePassedId: -1,
      gateStreak: 0,
      worldPos: { x: 0, y: 0, z: 0 },
      worldForward: { x: 0, y: 0, z: -1 },
      worldUp: { x: 0, y: 1, z: 0 },
      worldRight: { x: 1, y: 0, z: 0 },
    });
  });

  const pSlot = gridSlots[3];
  const playerStartS = sim.track.wrapS(pSlot.sOffset);
  racers.push({
    id: 'player',
    name: playerPreset.callsign,
    tailNumber: playerPreset.tailNumber,
    isPlayer: true,
    liveryId: sim.playerLivery,
    accentHex: playerPreset.accentHex,
    aiPreferredOffsetX: 0,
    aiPreferredOffsetY: 0,
    aiDecisionTimer: 0,
    aiSpeedBias: 1,
    s: playerStartS,
    lap: 1,
    totalProgress: pSlot.sOffset,
    offsetX: pSlot.ox,
    offsetY: pSlot.oy,
    velX: 0,
    velY: 0,
    speed: nextPhase === 'title' ? 165 : 0,
    targetSpeed: BASE_CRUISE_SPEED,
    bankAngle: 0,
    pitchAngle: 0,
    rollInputSmooth: 0,
    pitchInputSmooth: 0,
    yawInputSmooth: 0,
    barrelRollTimer: 0,
    barrelRollDir: 1,
    barrelRollAngle: 0,
    barrelRollCooldown: 0,
    afterburner: nextPhase === 'title' ? 0.65 : 0.35,
    vaporCone: 0,
    hitFlash: 0,
    boostEnergy: 100,
    boostActive: false,
    airbrakeActive: false,
    boostBurstTimer: 0,
    slipstreamCharge: 0,
    isDrafting: false,
    draftTargetId: null,
    position: 4,
    finished: false,
    finishTime: 0,
    lapStartTime: 0,
    bestLapTime: 0,
    lastLapTime: 0,
    lapTimes: [],
    gatesHit: 0,
    boostGatesHit: 0,
    barrelRolls: 0,
    overtakes: 0,
    maxSpeedKmh: 0,
    lastGatePassedId: -1,
    gateStreak: 0,
    worldPos: { x: 0, y: 0, z: 0 },
    worldForward: { x: 0, y: 0, z: -1 },
    worldUp: { x: 0, y: 1, z: 0 },
    worldRight: { x: 1, y: 0, z: 0 },
  });

  sim.racers = racers;
  sim.prevPlayerPosition = 4;

  // Initialize world transforms immediately
  for (const r of sim.racers) {
    // Title demo flies in clear open sky along the Harbor Straight ahead of the start gantry
    if (nextPhase === 'title') {
      r.s = sim.track.wrapS(r.s + 0.068 * totalLen);
    }
    syncRacerWorldTransform(r, sim.track);
  }
}

export function setPlayerLivery(sim: RaceSimState, liveryId: LiveryId): void {
  sim.playerLivery = liveryId;
  const preset = getLiveryPreset(liveryId);
  const rivalLiveries = pickRivalLiveries(liveryId);
  let rIdx = 0;
  for (const r of sim.racers) {
    if (r.isPlayer) {
      r.liveryId = liveryId;
      r.accentHex = preset.accentHex;
      r.name = preset.callsign;
      r.tailNumber = preset.tailNumber;
    } else {
      const rl = rivalLiveries[rIdx++];
      if (rl) {
        const rp = getLiveryPreset(rl);
        r.liveryId = rl;
        r.accentHex = rp.accentHex;
      }
    }
  }
}

export function syncRacerWorldTransform(r: RacerState, track: CircuitTrack): void {
  const frame = track.sampleAtS(r.s);
  r.worldPos.x = frame.pos.x + frame.right.x * r.offsetX + frame.up.x * r.offsetY;
  r.worldPos.y = frame.pos.y + frame.right.y * r.offsetX + frame.up.y * r.offsetY;
  r.worldPos.z = frame.pos.z + frame.right.z * r.offsetX + frame.up.z * r.offsetY;
  r.worldForward.x = frame.tangent.x;
  r.worldForward.y = frame.tangent.y;
  r.worldForward.z = frame.tangent.z;
  r.worldUp.x = frame.up.x;
  r.worldUp.y = frame.up.y;
  r.worldUp.z = frame.up.z;
  r.worldRight.x = frame.right.x;
  r.worldRight.y = frame.right.y;
  r.worldRight.z = frame.right.z;
}

export function getPlayerRacer(sim: RaceSimState): RacerState {
  return sim.racers.find((r) => r.isPlayer) ?? sim.racers[0];
}

export function speedToKmh(speedMs: number): number {
  return Math.round(speedMs * 4.25); // arcade sensation: ~870 km/h cruise, ~1350+ km/h boost
}

export function speedToMach(speedMs: number): number {
  return speedToKmh(speedMs) / 1225;
}

export function buildStandings(sim: RaceSimState): StandingEntry[] {
  const totalRaceDist = sim.track.totalLength * TOTAL_LAPS;
  const sorted = [...sim.racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });

  const leader = sorted[0];
  // Use steady reference pace so real-time gaps reflect actual seconds behind leader without jitter
  const avgPace =
    sim.raceTime > 1.5 && leader.totalProgress > 120
      ? Math.max(BASE_CRUISE_SPEED * 0.75, leader.totalProgress / sim.raceTime)
      : BASE_CRUISE_SPEED;

  return sorted.map((r, idx) => {
    const position = idx + 1;
    let gapSeconds = 0;
    if (position > 1) {
      if (r.finished && leader.finished) {
        gapSeconds = Math.max(0, r.finishTime - leader.finishTime);
      } else {
        const distGap = Math.max(0, leader.totalProgress - r.totalProgress);
        gapSeconds = distGap / avgPace;
      }
    }
    const remaining = Math.max(0, totalRaceDist - r.totalProgress);
    const displayTime = r.finished
      ? r.finishTime
      : sim.phase === 'gameover'
        ? sim.raceTime + remaining / avgPace
        : sim.raceTime + gapSeconds;
    return {
      id: r.id,
      name: r.name,
      tailNumber: r.tailNumber,
      isPlayer: r.isPlayer,
      position,
      finishTime: r.finishTime,
      displayTime,
      bestLapTime: r.bestLapTime,
      gapSeconds,
      accentHex: r.accentHex,
      liveryId: r.liveryId,
      finished: r.finished,
    };
  });
}

function updateRankings(sim: RaceSimState): void {
  const standings = buildStandings(sim);
  for (const s of standings) {
    const r = sim.racers.find((x) => x.id === s.id);
    if (r) r.position = s.position;
  }

  const player = getPlayerRacer(sim);
  if (sim.phase === 'playing' && sim.countdownTimer <= 0 && !player.finished) {
    if (player.position < sim.prevPlayerPosition) {
      const gained = sim.prevPlayerPosition - player.position;
      player.overtakes += gained;
      player.hitFlash = Math.max(player.hitFlash, 0.45);
      sim.pendingEvents.push({
        type: 'overtake',
        label: `OVERTAKE! P${player.position}`,
        value: player.position,
        racerId: player.id,
      });
    } else if (player.position > sim.prevPlayerPosition) {
      sim.pendingEvents.push({
        type: 'passed',
        label: `P${player.position}`,
        value: player.position,
        racerId: player.id,
      });
    }
  }
  sim.prevPlayerPosition = player.position;
}

function computeSlipstream(sim: RaceSimState, racer: RacerState, dt: number): void {
  let bestTarget: RacerState | null = null;
  let bestDist = Infinity;

  for (const other of sim.racers) {
    if (other.id === racer.id || other.finished) continue;
    const ahead = other.totalProgress - racer.totalProgress;
    if (ahead > 22 && ahead < 135) {
      const dx = other.offsetX - racer.offsetX;
      const dy = other.offsetY - racer.offsetY;
      const lateralDist = Math.hypot(dx, dy);
      if (lateralDist < 12.5 && ahead < bestDist) {
        bestDist = ahead;
        bestTarget = other;
      }
    }
  }

  const wasDrafting = racer.isDrafting;
  if (bestTarget && sim.countdownTimer <= 0 && !racer.finished) {
    racer.isDrafting = true;
    racer.draftTargetId = bestTarget.id;
    racer.slipstreamCharge = clamp(racer.slipstreamCharge + dt * 0.95, 0, 1);
    racer.boostEnergy = clamp(racer.boostEnergy + dt * 11, 0, 100);
    if (racer.isPlayer && !wasDrafting && racer.slipstreamCharge > 0.15) {
      sim.pendingEvents.push({ type: 'slipstream_lock', label: 'SLIPSTREAM', racerId: racer.id });
    }
  } else {
    racer.isDrafting = false;
    racer.draftTargetId = null;
    racer.slipstreamCharge = clamp(racer.slipstreamCharge - dt * 1.15, 0, 1);
  }
}

function computeAiInput(sim: RaceSimState, racer: RacerState, dt: number): RaceInput {
  const player = getPlayerRacer(sim);
  const track = sim.track;

  racer.aiDecisionTimer -= dt;
  if (racer.aiDecisionTimer <= 0) {
    racer.aiDecisionTimer = 0.65 + (Math.sin(sim.raceTime * 2.1 + racer.s * 0.01) * 0.5 + 0.5) * 0.8;
    // Find next gate ahead
    const lookS = track.wrapS(racer.s + 170);
    let nextGate = track.gates[0];
    let minAhead = Infinity;
    for (const g of track.gates) {
      const ahead = track.wrapS(g.s - racer.s);
      if (ahead > 25 && ahead < minAhead) {
        minAhead = ahead;
        nextGate = g;
      }
    }

    if (nextGate && minAhead < 380 && (nextGate.kind === 'boost' || racer.aiStyle !== 'charger')) {
      const jitter = racer.aiStyle === 'apex' ? 0 : Math.sin(sim.raceTime * 1.7 + racer.tailNumber.charCodeAt(0)) * 5.5;
      racer.aiPreferredOffsetX = nextGate.offsetX + jitter;
      racer.aiPreferredOffsetY = nextGate.offsetY;
    } else {
      const frameAhead = track.sampleAtS(lookS);
      if (racer.aiStyle === 'apex') {
        racer.aiPreferredOffsetX = clamp(frameAhead.curvature * -120, -24, 24);
        racer.aiPreferredOffsetY = Math.sin(sim.raceTime * 0.7) * 5;
      } else if (racer.aiStyle === 'drafter' && player.totalProgress > racer.totalProgress + 30) {
        racer.aiPreferredOffsetX = player.offsetX;
        racer.aiPreferredOffsetY = player.offsetY;
      } else {
        racer.aiPreferredOffsetX = Math.sin(sim.raceTime * 0.9 + racer.tailNumber.charCodeAt(1)) * 18;
        racer.aiPreferredOffsetY = Math.cos(sim.raceTime * 0.6) * 8;
      }
    }
  }

  // Slight lateral separation from nearby rivals so jets race side-by-side cleanly
  let avoidX = 0;
  let avoidY = 0;
  for (const other of sim.racers) {
    if (other.id === racer.id) continue;
    const ds = other.totalProgress - racer.totalProgress;
    if (Math.abs(ds) < 28) {
      const dx = racer.offsetX - other.offsetX;
      const dy = racer.offsetY - other.offsetY;
      const dist = Math.hypot(dx, dy);
      if (dist < 15 && dist > 0.01) {
        const push = (15 - dist) / 15;
        avoidX += (dx / dist) * push * 0.75;
        avoidY += (dy / dist) * push * 0.4;
      }
    }
  }

  const steerX = clamp((racer.aiPreferredOffsetX - racer.offsetX) * 0.095 + avoidX, -1, 1);
  const steerY = clamp((racer.aiPreferredOffsetY - racer.offsetY) * 0.095 + avoidY, -1, 1);

  // Subtle competitive rubber-banding so all 4 jets battle fiercely
  const gapToPlayer = racer.totalProgress - player.totalProgress;
  const shouldBoost =
    racer.boostEnergy > 38 &&
    (gapToPlayer < -55 || (racer.aiStyle === 'charger' && racer.boostEnergy > 68 && Math.abs(gapToPlayer) < 160));
  const shouldBrake = gapToPlayer > 290;

  return {
    steerX,
    steerY,
    boost: shouldBoost,
    brake: shouldBrake,
    rollLeft: false,
    rollRight: false,
  };
}

function advanceRacer(
  sim: RaceSimState,
  racer: RacerState,
  input: RaceInput,
  dt: number,
  isTitleDemo: boolean
): void {
  const track = sim.track;
  const totalLen = track.totalLength;
  const prevS = racer.s;

  // Cooldowns & timers
  racer.hitFlash = Math.max(0, racer.hitFlash - dt * 2.8);
  racer.boostBurstTimer = Math.max(0, racer.boostBurstTimer - dt);
  racer.barrelRollCooldown = Math.max(0, racer.barrelRollCooldown - dt);

  // Barrel roll trigger
  if (
    !isTitleDemo &&
    sim.countdownTimer <= 0 &&
    !racer.finished &&
    racer.barrelRollTimer <= 0 &&
    racer.barrelRollCooldown <= 0
  ) {
    if (input.rollLeft || input.rollRight) {
      racer.barrelRollDir = input.rollLeft ? -1 : 1;
      racer.barrelRollTimer = BARREL_ROLL_DURATION;
      racer.barrelRollCooldown = BARREL_ROLL_COOLDOWN;
      racer.barrelRollAngle = 0;
      racer.boostBurstTimer = Math.max(racer.boostBurstTimer, 0.42);
      racer.velX += racer.barrelRollDir * 36;
      racer.barrelRolls += 1;
      racer.hitFlash = Math.max(racer.hitFlash, 0.55);
      if (racer.isPlayer) {
        sim.pendingEvents.push({
          type: 'barrel_roll',
          label: 'BARREL ROLL',
          racerId: racer.id,
          intensity: racer.barrelRollDir,
        });
      }
    }
  }

  // Active barrel roll snap animation (smooth ease-in-out full 360°)
  if (racer.barrelRollTimer > 0) {
    racer.barrelRollTimer = Math.max(0, racer.barrelRollTimer - dt);
    const p = 1 - racer.barrelRollTimer / BARREL_ROLL_DURATION;
    const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    racer.barrelRollAngle = eased * Math.PI * 2 * racer.barrelRollDir;
  } else {
    racer.barrelRollAngle = 0;
  }

  // Lateral / vertical steering physics
  const steerResponsiveness = racer.finished ? 2.5 : 5.8;
  const maxLateralSpeed = racer.boostActive ? 54 : 46;
  const maxVerticalSpeed = 34;

  // When no input is given, softly relax toward corridor center so flights feel heroic and natural
  const targetVelX = input.steerX * maxLateralSpeed + (Math.abs(input.steerX) < 0.05 ? -racer.offsetX * 0.25 : 0);
  const targetVelY = input.steerY * maxVerticalSpeed + (Math.abs(input.steerY) < 0.05 ? -racer.offsetY * 0.28 : 0);

  racer.velX = damp(racer.velX, targetVelX, steerResponsiveness, dt);
  racer.velY = damp(racer.velY, targetVelY, steerResponsiveness, dt);

  racer.offsetX += racer.velX * dt;
  racer.offsetY += racer.velY * dt;

  // Soft elastic air-cushion corridor bounds
  if (racer.offsetX > TRACK_HALF_WIDTH) {
    racer.offsetX = TRACK_HALF_WIDTH;
    racer.velX *= -0.35;
  } else if (racer.offsetX < -TRACK_HALF_WIDTH) {
    racer.offsetX = -TRACK_HALF_WIDTH;
    racer.velX *= -0.35;
  }
  if (racer.offsetY > TRACK_HALF_HEIGHT) {
    racer.offsetY = TRACK_HALF_HEIGHT;
    racer.velY *= -0.35;
  } else if (racer.offsetY < -TRACK_HALF_HEIGHT) {
    racer.offsetY = -TRACK_HALF_HEIGHT;
    racer.velY *= -0.35;
  }

  // Countdown hover staging
  if (sim.phase === 'playing' && sim.countdownTimer > 0) {
    racer.speed = damp(racer.speed, 12, 4, dt);
    const pulse = 0.55 + Math.sin(sim.countdownTimer * 10) * 0.14;
    racer.afterburner = damp(racer.afterburner, input.boost ? 0.92 : pulse, 8, dt);
    racer.rollInputSmooth = damp(racer.rollInputSmooth, input.steerX * 0.4, 8, dt);
    racer.bankAngle = damp(racer.bankAngle, -input.steerX * 0.22, 6, dt);
    racer.pitchAngle = damp(racer.pitchAngle, input.steerY * 0.12, 6, dt);
    syncRacerWorldTransform(racer, track);
    return;
  }

  // Boost & Airbrake logic
  const canBoost = racer.boostEnergy > 1.5;
  racer.boostActive = !isTitleDemo && !racer.finished && input.boost && canBoost;
  racer.airbrakeActive = !isTitleDemo && !racer.finished && input.brake && !racer.boostActive;

  if (racer.boostActive) {
    racer.boostEnergy = clamp(racer.boostEnergy - dt * 28, 0, 100);
  } else {
    // Passive recharge + drafting recharge
    const passiveRate = racer.airbrakeActive ? 18 : 10.5;
    racer.boostEnergy = clamp(racer.boostEnergy + dt * passiveRate, 0, 100);
  }

  // Speed calculation
  let desiredSpeed = BASE_CRUISE_SPEED;
  if (isTitleDemo) {
    desiredSpeed = 165;
  } else if (racer.finished) {
    desiredSpeed = BASE_CRUISE_SPEED * 0.9;
  } else {
    if (!racer.isPlayer) {
      const player = getPlayerRacer(sim);
      const gap = racer.totalProgress - player.totalProgress;
      // Gentle pack tension so races stay exhilarating wheel-to-wheel
      const rubberBand = clamp(-gap * 0.095, -24, 30);
      desiredSpeed = BASE_CRUISE_SPEED * racer.aiSpeedBias + rubberBand;
    }

    if (racer.boostActive) desiredSpeed = Math.max(desiredSpeed + 78, MAX_BOOST_SPEED * 0.92);
    if (racer.airbrakeActive) desiredSpeed = AIRBRAKE_SPEED;
    if (racer.boostBurstTimer > 0) desiredSpeed += BOOST_GATE_BONUS_SPEED;
    if (racer.isDrafting) desiredSpeed += 38 * racer.slipstreamCharge;
  }

  const accelRate = racer.boostActive || racer.boostBurstTimer > 0 ? 4.2 : 2.3;
  racer.speed = damp(racer.speed, desiredSpeed, accelRate, dt);

  const frame = track.sampleAtS(racer.s);
  const kmh = speedToKmh(racer.speed);
  if (kmh > racer.maxSpeedKmh) racer.maxSpeedKmh = kmh;

  // Check Mach 1 supersonic shockwave burst for player
  const mach = speedToMach(racer.speed);
  if (racer.isPlayer && sim.phase === 'playing' && !isTitleDemo) {
    if (mach >= 1.0 && !sim.sonicBoomFired) {
      sim.sonicBoomFired = true;
      sim.pendingEvents.push({ type: 'sonic_boom', label: 'MACH 1.0', value: mach, racerId: racer.id });
    } else if (mach < 0.94) {
      sim.sonicBoomFired = false;
    }
  }

  // Advance spline position
  const ds = racer.speed * dt;
  const nextRawS = prevS + ds;
  racer.s = track.wrapS(nextRawS);
  racer.totalProgress += ds;

  // Control surfaces & visual flight attitude
  const turnBank = clamp(-frame.curvature * 14, -0.78, 0.78);
  const steerBank = clamp(-input.steerX * 0.92, -0.95, 0.95);
  const targetBank = turnBank * 0.45 + steerBank * 0.85;
  racer.bankAngle = damp(racer.bankAngle, targetBank, 7.5, dt);
  racer.pitchAngle = damp(racer.pitchAngle, input.steerY * 0.34, 7.5, dt);
  racer.rollInputSmooth = damp(racer.rollInputSmooth, input.steerX, 11, dt);
  racer.pitchInputSmooth = damp(racer.pitchInputSmooth, input.steerY, 11, dt);
  racer.yawInputSmooth = damp(racer.yawInputSmooth, clamp(input.steerX * 0.7 - frame.curvature * 8, -1, 1), 10, dt);

  const targetAfterburner = racer.boostActive || racer.boostBurstTimer > 0
    ? 1.0
    : racer.airbrakeActive
    ? 0.14
    : isTitleDemo
    ? 0.62
    : 0.46 + clamp((racer.speed - BASE_CRUISE_SPEED) / 140, 0, 0.35);
  racer.afterburner = damp(racer.afterburner, targetAfterburner, 10, dt);

  // Transonic condensation vapor cone surges near & past Mach 1
  const targetVapor = racer.boostActive || mach >= 0.94 || racer.boostBurstTimer > 0.15
    ? clamp((mach - 0.85) * 3.8, 0, 1)
    : 0;
  racer.vaporCone = damp(racer.vaporCone, targetVapor, 9, dt);

  if (!isTitleDemo && !racer.finished) {
    // Gate passage detection (handles wrap-around safely)
    for (const gate of track.gates) {
      const crossed =
        (prevS < gate.s && nextRawS >= gate.s) ||
        (nextRawS >= totalLen && gate.s === 0);
      if (!crossed) continue;

      // Start gate counts lap completion only after jet has raced meaningfully
      if (gate.kind === 'start') {
        if (racer.totalProgress > totalLen * 0.4) {
          const lapTime = sim.raceTime - racer.lapStartTime;
          if (lapTime > 4) {
            racer.lastLapTime = lapTime;
            racer.lapTimes.push(lapTime);
            if (racer.bestLapTime === 0 || lapTime < racer.bestLapTime) {
              racer.bestLapTime = lapTime;
            }
          }
          racer.lapStartTime = sim.raceTime;
          racer.lap += 1;
          racer.hitFlash = 0.7;

          if (racer.lap > TOTAL_LAPS) {
            racer.finished = true;
            racer.finishTime = sim.raceTime;
            if (racer.isPlayer) {
              sim.pendingEvents.push({
                type: 'race_finish',
                label: 'FINISH!',
                value: racer.position,
                racerId: racer.id,
              });
            }
          } else if (racer.isPlayer && !sim.lapBannerShown[racer.lap]) {
            sim.lapBannerShown[racer.lap] = true;
            if (racer.lap === TOTAL_LAPS) {
              sim.pendingEvents.push({
                type: 'final_lap',
                label: 'FINAL LAP',
                value: racer.lap,
                racerId: racer.id,
              });
            } else {
              sim.pendingEvents.push({
                type: 'lap_complete',
                label: `LAP ${racer.lap} / ${TOTAL_LAPS}`,
                value: racer.lap,
                racerId: racer.id,
              });
            }
          }
        }
        continue;
      }

      const dx = racer.offsetX - gate.offsetX;
      const dy = racer.offsetY - gate.offsetY;
      const dist = Math.hypot(dx, dy);
      if (dist <= gate.radius + 5.5) {
        racer.gatesHit += 1;
        racer.lastGatePassedId = gate.id;
        racer.gateStreak += 1;
        racer.hitFlash = 0.9;
        if (gate.kind === 'boost') {
          racer.boostGatesHit += 1;
          racer.boostBurstTimer = Math.max(racer.boostBurstTimer, 1.05);
          racer.boostEnergy = clamp(racer.boostEnergy + 34, 0, 100);
          if (racer.isPlayer) {
            sim.pendingEvents.push({
              type: 'boost_gate',
              label: 'BOOST GATE',
              value: racer.gateStreak,
              racerId: racer.id,
            });
          }
        } else {
          racer.boostEnergy = clamp(racer.boostEnergy + 14, 0, 100);
          if (racer.isPlayer) {
            sim.pendingEvents.push({
              type: 'checkpoint_gate',
              label: 'PERFECT GATE',
              value: racer.gateStreak,
              racerId: racer.id,
            });
          }
        }
      } else {
        racer.gateStreak = 0;
      }
    }
  }

  syncRacerWorldTransform(racer, track);
}

function resolveJetToJetWake(sim: RaceSimState): void {
  for (let i = 0; i < sim.racers.length; i++) {
    for (let j = i + 1; j < sim.racers.length; j++) {
      const a = sim.racers[i];
      const b = sim.racers[j];
      const ds = Math.abs(a.totalProgress - b.totalProgress);
      if (ds > 14) continue;
      const dx = b.offsetX - a.offsetX;
      const dy = b.offsetY - a.offsetY;
      const dist = Math.hypot(dx, dy);
      const minSep = 12.5;
      if (dist < minSep && dist > 0.001) {
        const push = (minSep - dist) * 0.5;
        const nx = dx / dist;
        const ny = dy / dist;
        a.offsetX -= nx * push;
        a.offsetY -= ny * push;
        b.offsetX += nx * push;
        b.offsetY += ny * push;
        a.velX -= nx * 18;
        b.velX += nx * 18;
        if ((a.isPlayer || b.isPlayer) && sim.phase === 'playing' && sim.countdownTimer <= 0) {
          a.hitFlash = Math.max(a.hitFlash, 0.35);
          b.hitFlash = Math.max(b.hitFlash, 0.35);
          sim.pendingEvents.push({ type: 'jet_bump', intensity: 0.45 });
        }
      }
    }
  }
}

export function stepRaceSim(
  sim: RaceSimState,
  rawDt: number,
  playerInput: RaceInput,
  wallClockDt?: number
): RaceEvent[] {
  const dt = clamp(rawDt, 0, 0.05);
  // Real wall-clock timing delta prevents frame drops from slowing down countdown, race timer, lap times, or records
  const clockDt = wallClockDt !== undefined ? Math.max(0, wallClockDt) : dt;
  sim.pendingEvents = [];

  if (sim.phase === 'paused') {
    return sim.pendingEvents;
  }

  if (sim.phase === 'title') {
    sim.timeElapsedTitle += dt;
    // Cinematic diamond formation flyby along the canyon track
    const formations = [
      { ox: 14, oy: 4, sLag: 0 },
      { ox: -15, oy: 6, sLag: -16 },
      { ox: 26, oy: -4, sLag: -26 },
      { ox: 0, oy: 0, sLag: -8 }, // Player hero center stage
    ];
    for (let i = 0; i < sim.racers.length; i++) {
      const r = sim.racers[i];
      const f = formations[i];
      const swayX = Math.sin(sim.timeElapsedTitle * 0.7 + i * 1.1) * 4.5;
      const swayY = Math.cos(sim.timeElapsedTitle * 0.55 + i * 0.9) * 3.0;
      advanceRacer(
        sim,
        r,
        {
          steerX: clamp((f.ox + swayX - r.offsetX) * 0.1, -0.5, 0.5),
          steerY: clamp((f.oy + swayY - r.offsetY) * 0.1, -0.4, 0.4),
          boost: false,
          brake: false,
          rollLeft: false,
          rollRight: false,
        },
        dt,
        true
      );
    }
    return sim.pendingEvents;
  }

  if (sim.phase === 'gameover') {
    // Keep jets majestically cruising past the finish line while podium shows
    for (const r of sim.racers) {
      advanceRacer(
        sim,
        r,
        {
          steerX: clamp(-r.offsetX * 0.06, -0.35, 0.35),
          steerY: clamp(-r.offsetY * 0.06, -0.25, 0.25),
          boost: false,
          brake: false,
          rollLeft: false,
          rollRight: false,
        },
        dt,
        true
      );
    }
    return sim.pendingEvents;
  }

  // Playing phase
  if (sim.hitstopTimer > 0) {
    sim.hitstopTimer = Math.max(0, sim.hitstopTimer - dt);
    return sim.pendingEvents;
  }

  if (sim.countdownTimer > 0) {
    sim.countdownTimer = Math.max(0, sim.countdownTimer - clockDt);
    const ceilVal = Math.ceil(sim.countdownTimer);
    if (ceilVal < sim.lastCountdownInt && ceilVal >= 1) {
      sim.lastCountdownInt = ceilVal;
      sim.pendingEvents.push({ type: 'countdown_tick', value: ceilVal, label: String(ceilVal) });
    }
    if (sim.countdownTimer === 0) {
      sim.lastCountdownInt = 0;
      // Launch boost kick!
      for (const r of sim.racers) {
        r.boostBurstTimer = r.isPlayer ? 0.55 : 0.4;
        r.speed = 115;
      }
      sim.pendingEvents.push({ type: 'race_go', label: 'GO!' });
    }
  } else {
    sim.raceTime += clockDt;
  }

  for (const r of sim.racers) {
    if (r.isRemoteHuman) {
      computeSlipstream(sim, r, dt);
      continue;
    }
    const input = r.isPlayer ? playerInput : computeAiInput(sim, r, dt);
    advanceRacer(sim, r, input, dt, false);
    computeSlipstream(sim, r, dt);
  }

  resolveJetToJetWake(sim);
  updateRankings(sim);

  // Check race finish for player
  const player = getPlayerRacer(sim);
  if (player.finished && !sim.finishSnapshot) {
    const standings = buildStandings(sim);
    sim.finishSnapshot = {
      position: player.position,
      finishTime: player.finishTime,
      bestLapTime: player.bestLapTime || player.finishTime,
      gatesHit: player.gatesHit,
      boostGatesHit: player.boostGatesHit,
      barrelRolls: player.barrelRolls,
      overtakes: player.overtakes,
      maxSpeedKmh: player.maxSpeedKmh,
      isNewRecord: false,
      standings,
    };
    sim.phase = 'gameover';
  }

  return sim.pendingEvents;
}

export function getSectorName(s: number, track: CircuitTrack = CIRCUIT_TRACK): string {
  const frame = track.sampleAtS(s);
  if (frame.t > 0.94 || frame.t < 0.25) return SECTOR_NAMES[0];
  return SECTOR_NAMES[frame.sectorIndex] ?? SECTOR_NAMES[0];
}

export function formatRaceTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const hundredths = Math.floor((safe * 100) % 100);
  return `${mins}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}
