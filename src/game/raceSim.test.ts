import test from 'node:test';
import assert from 'node:assert/strict';
import { CIRCUIT_TRACK, createCircuitTrack, TRACK_HALF_WIDTH } from './track';
import {
  BARREL_ROLL_COOLDOWN,
  buildStandings,
  COUNTDOWN_DURATION,
  createRaceSim,
  formatRaceTime,
  getPlayerRacer,
  resetRace,
  setPlayerLivery,
  speedToKmh,
  stepRaceSim,
  TOTAL_LAPS,
  type RaceSimState,
} from './raceSim';
import type { RaceInput } from './types';

const IDLE_INPUT: RaceInput = {
  steerX: 0,
  steerY: 0,
  boost: false,
  brake: false,
  rollLeft: false,
  rollRight: false,
};

function advancePastCountdown(sim: RaceSimState): void {
  const steps = Math.ceil((COUNTDOWN_DURATION + 0.1) / 0.04);
  for (let i = 0; i < steps; i++) {
    stepRaceSim(sim, 0.04, IDLE_INPUT);
  }
}

test('circuit track spline is closed and unit-normalized', () => {
  const f0 = CIRCUIT_TRACK.sampleAtS(0);
  const fEnd = CIRCUIT_TRACK.sampleAtS(CIRCUIT_TRACK.totalLength - 0.001);
  const dist = Math.hypot(f0.pos.x - fEnd.pos.x, f0.pos.y - fEnd.pos.y, f0.pos.z - fEnd.pos.z);
  assert.ok(dist < 1.0, `Expected closed track seam < 1m, got ${dist}`);
  const tLen = Math.hypot(f0.tangent.x, f0.tangent.y, f0.tangent.z);
  assert.ok(Math.abs(tLen - 1) < 0.001, 'Tangent should be unit length');
  assert.ok(CIRCUIT_TRACK.totalLength > 2500, 'Circuit should be long enough for thrilling racing');
  assert.ok(CIRCUIT_TRACK.gates.length >= 12, 'Circuit should contain multiple racing gates');
});

test('sim initializes 4 distinct racers with unique liveries', () => {
  const sim = createRaceSim('crimson_fury');
  assert.equal(sim.racers.length, 4);
  const liveryIds = new Set(sim.racers.map((r) => r.liveryId));
  assert.equal(liveryIds.size, 4, 'All 4 jets should have distinct liveries');
  const player = getPlayerRacer(sim);
  assert.equal(player.liveryId, 'crimson_fury');

  setPlayerLivery(sim, 'storm_cobalt');
  const updatedIds = new Set(sim.racers.map((r) => r.liveryId));
  assert.equal(updatedIds.size, 4);
  assert.equal(getPlayerRacer(sim).liveryId, 'storm_cobalt');
});

test('countdown emits 3, 2, 1, GO! and player survives idle flight inside bounds', () => {
  const sim = createRaceSim('apex_gold');
  resetRace(sim, 'playing', 'apex_gold');
  const events: string[] = [];
  for (let i = 0; i < 200; i++) {
    const evs = stepRaceSim(sim, 0.03, IDLE_INPUT);
    for (const e of evs) events.push(`${e.type}:${e.value ?? ''}`);
  }
  assert.ok(events.includes('countdown_tick:3'));
  assert.ok(events.includes('countdown_tick:2'));
  assert.ok(events.includes('countdown_tick:1'));
  assert.ok(events.includes('race_go:'));

  const player = getPlayerRacer(sim);
  assert.ok(player.speed > 120, 'Player jet should fly forward after GO even without input');
  assert.ok(Math.abs(player.offsetX) <= TRACK_HALF_WIDTH, 'Player stays within corridor bounds');
  assert.equal(sim.phase, 'playing');
});

test('boost increases speed and drains energy while barrel roll triggers cooldown burst', () => {
  const sim = createRaceSim('apex_gold');
  resetRace(sim, 'playing');
  advancePastCountdown(sim);
  const player = getPlayerRacer(sim);
  const cruiseSpeed = player.speed;
  const startEnergy = player.boostEnergy;

  for (let i = 0; i < 12; i++) {
    stepRaceSim(sim, 0.04, { ...IDLE_INPUT, boost: true });
  }
  assert.ok(player.speed > cruiseSpeed + 30, 'Boost should accelerate significantly');
  assert.ok(player.boostEnergy < startEnergy - 5, 'Boost should consume energy');

  const rollEvs = stepRaceSim(sim, 0.04, { ...IDLE_INPUT, rollRight: true });
  assert.ok(rollEvs.some((e) => e.type === 'barrel_roll'));
  assert.equal(player.barrelRolls, 1);
  assert.ok(player.barrelRollCooldown > BARREL_ROLL_COOLDOWN - 0.15);
  assert.ok(player.barrelRollTimer > 0);
});

test('slipstream drafting activates when tucked behind a rival jet', () => {
  const sim = createRaceSim('apex_gold');
  resetRace(sim, 'playing');
  advancePastCountdown(sim);
  const player = getPlayerRacer(sim);
  const rival = sim.racers.find((r) => !r.isPlayer)!;

  rival.totalProgress = player.totalProgress + 65;
  rival.s = CIRCUIT_TRACK.wrapS(player.s + 65);
  rival.offsetX = player.offsetX;
  rival.offsetY = player.offsetY;

  for (let i = 0; i < 12; i++) {
    stepRaceSim(sim, 0.04, IDLE_INPUT);
    rival.totalProgress = player.totalProgress + 60;
    rival.offsetX = player.offsetX;
    rival.offsetY = player.offsetY;
  }

  assert.equal(player.isDrafting, true);
  assert.ok(player.slipstreamCharge > 0.25);
});

test('completing all laps transitions to finish podium with valid standings', () => {
  const sim = createRaceSim('apex_gold');
  resetRace(sim, 'playing');
  advancePastCountdown(sim);
  const player = getPlayerRacer(sim);

  // Advance laps cleanly across the start/finish line
  for (let lap = 1; lap <= TOTAL_LAPS; lap++) {
    player.s = CIRCUIT_TRACK.totalLength - 8;
    player.totalProgress = lap * CIRCUIT_TRACK.totalLength - 8;
    sim.raceTime += 14.5;
    stepRaceSim(sim, 0.05, { ...IDLE_INPUT, boost: true });
  }

  assert.equal(sim.phase, 'gameover');
  assert.ok(sim.finishSnapshot !== null);
  assert.equal(sim.finishSnapshot!.standings.length, 4);
  assert.ok(player.finished);
  assert.ok(speedToKmh(220) > 800);
  assert.equal(formatRaceTime(75.34), '1:15.34');
});

test('altitude and circuit progress smoothly cycle through all 4 biomes', async () => {
  const { computeBiomeState } = await import('./biomes');
  const seen = new Set<string>();
  for (let i = 0; i < 16; i++) {
    const bw = computeBiomeState(i / 16, 60 + (i % 4) * 45);
    seen.add(bw.dominant);
    const totalWeight = bw.weights.harbor + bw.weights.forest + bw.weights.desert + bw.weights.volcano;
    assert.ok(Math.abs(totalWeight - 1) < 0.001, 'Biome blend weights should sum to 1');
  }
  assert.ok(seen.has('harbor'));
  assert.ok(seen.has('forest'));
  assert.ok(seen.has('desert'));
  assert.ok(seen.has('volcano'));
});

test('real wall-clock timing drives clock accurately and ranks standings strictly timing-wise', () => {
  const sim = createRaceSim('apex_gold');
  sim.phase = 'playing';
  sim.countdownTimer = 0;
  // Simulate slow physics frames (dt clamped 0.05s) while real wall clock elapsed 0.25s per tick
  for (let i = 0; i < 4; i++) {
    stepRaceSim(sim, 0.05, IDLE_INPUT, 0.25);
  }
  assert.ok(Math.abs(sim.raceTime - 1.0) < 0.001, `Expected real clock 1.0s, got ${sim.raceTime}`);

  // Force explicit finish times out of roster order and confirm strict ascending time ranking
  sim.racers[0].finished = true;
  sim.racers[0].finishTime = 78.5;
  sim.racers[1].finished = true;
  sim.racers[1].finishTime = 72.1;
  sim.racers[2].finished = true;
  sim.racers[2].finishTime = 75.4;
  sim.racers[3].finished = true;
  sim.racers[3].finishTime = 71.8;

  const standings = buildStandings(sim);
  assert.deepEqual(
    standings.map((s) => s.finishTime),
    [71.8, 72.1, 75.4, 78.5],
    'Standings must be strictly sorted by fastest real finishTime'
  );
  assert.equal(standings[0].position, 1);
  assert.ok(Math.abs(standings[1].gapSeconds - 0.3) < 0.001);
  assert.equal(standings[0].displayTime, 71.8);
});

test('procedural track generator creates distinct closed circuits across seeds', () => {
  const seeds = [10421, 55892, 91304, 241990, 482011, 773128];
  const tracks = seeds.map((s) => createCircuitTrack(s));

  const lengths = new Set(tracks.map((t) => Math.round(t.totalLength)));
  const names = new Set(tracks.map((t) => t.name));
  const archetypes = new Set(tracks.map((t) => t.archetype));

  assert.ok(lengths.size === seeds.length, 'Each seed should produce a unique track length');
  assert.ok(names.size >= seeds.length - 1, 'Tracks should get distinct names');
  assert.ok(archetypes.size >= 3, 'Seeds should hit multiple distinct circuit archetypes');

  for (const t of tracks) {
    const f0 = t.sampleAtS(0);
    const fEnd = t.sampleAtS(t.totalLength - 0.001);
    const seam = Math.hypot(f0.pos.x - fEnd.pos.x, f0.pos.y - fEnd.pos.y, f0.pos.z - fEnd.pos.z);
    assert.ok(seam < 1.5, `Seed ${t.seed} seam too wide: ${seam}`);
    assert.ok(t.totalLength > 3200, `Seed ${t.seed} track too short: ${t.totalLength}`);
    assert.equal(t.gates.length, 16, 'Each circuit should have 1 start + 15 racing rings');
    for (const f of t.frames) {
      assert.ok(f.pos.y >= 50, `Seed ${t.seed} dipped too low over water: y=${f.pos.y}`);
      assert.ok(Number.isFinite(f.pos.x) && Number.isFinite(f.pos.z));
    }
    assert.ok(t.startLinePoint.x >= 0 && t.startLinePoint.x <= 1);
    assert.ok(t.startLinePoint.y >= 0 && t.startLinePoint.y <= 1);
  }
});
