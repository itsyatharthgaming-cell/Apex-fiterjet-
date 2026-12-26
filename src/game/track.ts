import type { TrackFrame, TrackGate, Vec3 } from './types';

export const TRACK_HALF_WIDTH = 48;
export const TRACK_HALF_HEIGHT = 29;
export const TRACK_SAMPLE_COUNT = 360;

export const SECTOR_NAMES = [
  'HARBOR STRAIGHT',
  'TWIN SPIRES',
  'CLIFFSIDE HAIRPIN',
  'SKY RIDGE DIVE',
];

// Sculpted closed-loop 3D coastal canyon & skyline circuit.
// Y is altitude above sea level (ocean at y = 0).
const CONTROL_POINTS: Vec3[] = [
  { x: 0, y: 58, z: 0 }, // Start/Finish gantry over sunlit bay
  { x: 0, y: 56, z: -360 }, // Fast harbor opening straight
  { x: 140, y: 66, z: -720 }, // Sweeping right into glass towers
  { x: 420, y: 88, z: -980 }, // Twin spires climb
  { x: 760, y: 112, z: -920 }, // Bridge arch high turn
  { x: 980, y: 94, z: -610 }, // Descending canyon chicane
  { x: 960, y: 74, z: -200 }, // Sea stack ocean skim straight
  { x: 820, y: 108, z: 220 }, // Offshore wind turbine sweep
  { x: 560, y: 175, z: 540 }, // Dramatic climb toward high ridge
  { x: 220, y: 205, z: 660 }, // Cloud-crest apex overlooking bay
  { x: -160, y: 162, z: 610 }, // Supersonic dive launch
  { x: -340, y: 92, z: 360 }, // Final cliffside banked bowl
  { x: -210, y: 62, z: 160 }, // Aligning straight into gantry
];

function vAdd(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function vSub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function vScale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

function vLen(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

function vNorm(a: Vec3): Vec3 {
  const l = vLen(a) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}

function vCross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function vDot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function catmullRom(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    z:
      0.5 *
      (2 * p1.z +
        (-p0.z + p2.z) * t +
        (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
        (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
  };
}

function evalClosedSpline(u: number): Vec3 {
  const n = CONTROL_POINTS.length;
  const wrapped = ((u % 1) + 1) % 1;
  const scaled = wrapped * n;
  const i1 = Math.floor(scaled) % n;
  const localT = scaled - Math.floor(scaled);
  const p0 = CONTROL_POINTS[(i1 - 1 + n) % n];
  const p1 = CONTROL_POINTS[i1];
  const p2 = CONTROL_POINTS[(i1 + 1) % n];
  const p3 = CONTROL_POINTS[(i1 + 2) % n];
  return catmullRom(p0, p1, p2, p3, localT);
}

export interface MinimapPoint {
  x: number;
  y: number;
}

export interface CircuitTrack {
  seed: number;
  name: string;
  archetype: string;
  frames: TrackFrame[];
  totalLength: number;
  gates: TrackGate[];
  minimapPoints: MinimapPoint[];
  startLinePoint: MinimapPoint;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  sampleAtS: (s: number) => TrackFrame;
  wrapS: (s: number) => number;
  worldToMinimap: (pos: Vec3) => MinimapPoint;
  toWorldPoint: (s: number, offsetX: number, offsetY: number) => Vec3;
}

interface TrackArchetype {
  id: string;
  names: string[];
  pointCount: number;
  baseRadiusX: number;
  baseRadiusZ: number;
  harmonics: Array<{ freq: number; amp: number; phaseOffset: number }>;
  elevBase: number;
  elevAmp: number;
  elevFreq: number;
}

const TRACK_ARCHETYPES: TrackArchetype[] = [
  {
    id: 'sweep',
    names: ['HARBOR SWEEP', 'SUNSET CRESCENT', 'AZURE ARC'],
    pointCount: 14,
    baseRadiusX: 780,
    baseRadiusZ: 880,
    harmonics: [
      { freq: 2, amp: 0.16, phaseOffset: 0.2 },
      { freq: 3, amp: 0.14, phaseOffset: 1.1 },
    ],
    elevBase: 112,
    elevAmp: 74,
    elevFreq: 1,
  },
  {
    id: 'serpent',
    names: ['SKY SERPENT', 'WINDING SPIRE', 'COBRA RIDGE'],
    pointCount: 16,
    baseRadiusX: 860,
    baseRadiusZ: 920,
    harmonics: [
      { freq: 3, amp: 0.22, phaseOffset: 0.5 },
      { freq: 4, amp: 0.14, phaseOffset: 2.1 },
    ],
    elevBase: 122,
    elevAmp: 82,
    elevFreq: 2,
  },
  {
    id: 'twin_apex',
    names: ['TWIN APEX', 'DRAGON BOWL', 'SOLAR LOOP'],
    pointCount: 15,
    baseRadiusX: 920,
    baseRadiusZ: 740,
    harmonics: [
      { freq: 2, amp: 0.28, phaseOffset: 0.9 },
      { freq: 5, amp: 0.08, phaseOffset: 0.4 },
    ],
    elevBase: 126,
    elevAmp: 86,
    elevFreq: 1,
  },
  {
    id: 'chicane',
    names: ['STORM CHICANE', 'THUNDER CANYON', 'APEX LABYRINTH'],
    pointCount: 16,
    baseRadiusX: 840,
    baseRadiusZ: 860,
    harmonics: [
      { freq: 4, amp: 0.2, phaseOffset: 0.3 },
      { freq: 2, amp: 0.12, phaseOffset: 1.6 },
    ],
    elevBase: 118,
    elevAmp: 76,
    elevFreq: 2,
  },
  {
    id: 'spiral',
    names: ['CLOUD SPIRAL', 'STRATO RING', 'AURORA CIRCUIT'],
    pointCount: 14,
    baseRadiusX: 900,
    baseRadiusZ: 900,
    harmonics: [
      { freq: 3, amp: 0.18, phaseOffset: 1.8 },
      { freq: 1, amp: 0.12, phaseOffset: 0.7 },
    ],
    elevBase: 130,
    elevAmp: 88,
    elevFreq: 1,
  },
  {
    id: 'hyper_oval',
    names: ['HYPER VELODROME', 'MACH RUN', 'COMET BAY'],
    pointCount: 12,
    baseRadiusX: 690,
    baseRadiusZ: 1080,
    harmonics: [
      { freq: 2, amp: 0.12, phaseOffset: 0.0 },
      { freq: 4, amp: 0.09, phaseOffset: 0.8 },
    ],
    elevBase: 110,
    elevAmp: 68,
    elevFreq: 2,
  },
];

function makeRng(seed: number): () => number {
  let t = (seed >>> 0) || 1;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateTrackSeed(): number {
  return Math.floor(1000 + Math.random() * 998000);
}

function buildControlPoints(seed: number): {
  points: Vec3[];
  archetype: TrackArchetype;
  name: string;
} {
  if (seed === 0) {
    return {
      points: CONTROL_POINTS,
      archetype: TRACK_ARCHETYPES[0],
      name: 'GOLDEN HARBOR GP',
    };
  }

  const rng = makeRng(seed);
  const archetype = TRACK_ARCHETYPES[Math.floor(rng() * TRACK_ARCHETYPES.length)];
  const baseName = archetype.names[Math.floor(rng() * archetype.names.length)];
  const codeNum = (Math.abs(seed) % 900) + 100;
  const name = `${baseName} #${codeNum}`;

  const n = archetype.pointCount;
  const mirror = rng() < 0.5 ? -1 : 1;
  const rotAngle = rng() * Math.PI * 2;
  const cosR = Math.cos(rotAngle);
  const sinR = Math.sin(rotAngle);

  const rxScale = 0.88 + rng() * 0.24;
  const rzScale = 0.88 + rng() * 0.24;
  const hPhases = archetype.harmonics.map((h) => h.phaseOffset + rng() * Math.PI * 2);
  const hAmps = archetype.harmonics.map((h) => h.amp * (0.75 + rng() * 0.5));
  const elevPhase = rng() * Math.PI * 2;
  const elevSecondaryPhase = rng() * Math.PI * 2;

  // Polar-ordered control points guarantee zero self-intersections and smooth racing flow
  const raw: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const theta = (i / n) * Math.PI * 2;
    let radMod = 1.0;
    for (let k = 0; k < archetype.harmonics.length; k++) {
      radMod += Math.sin(theta * archetype.harmonics[k].freq + hPhases[k]) * hAmps[k];
    }
    radMod += (rng() - 0.5) * 0.14;
    radMod = Math.max(0.58, Math.min(1.38, radMod));

    const lx = Math.cos(theta) * archetype.baseRadiusX * rxScale * radMod * mirror;
    const lz = Math.sin(theta) * archetype.baseRadiusZ * rzScale * radMod;

    // Rotate layout in XZ plane
    const x = lx * cosR - lz * sinR;
    const z = lx * sinR + lz * cosR;

    // Rollercoaster elevation profile safely above sea level (y >= 54, peak up to ~225)
    const climbWave =
      Math.sin(theta * archetype.elevFreq + elevPhase) * archetype.elevAmp * 0.72 +
      Math.cos(theta * (archetype.elevFreq + 1) + elevSecondaryPhase) * archetype.elevAmp * 0.28;
    const y = Math.max(54, Math.min(230, archetype.elevBase + climbWave));
    raw.push({ x, y, z });
  }

  // Re-anchor so the start/finish point sits cleanly at the origin area with a fast straight feel
  const p0 = raw[0];
  const p1 = raw[1];
  const startDx = p1.x - p0.x;
  const startDz = p1.z - p0.z;
  const startHeading = Math.atan2(startDx, -startDz);
  const alignCos = Math.cos(-startHeading);
  const alignSin = Math.sin(-startHeading);

  const aligned = raw.map((pt) => {
    const sx = pt.x - p0.x;
    const sz = pt.z - p0.z;
    return {
      x: sx * alignCos - sz * alignSin,
      y: pt.y,
      z: sx * alignSin + sz * alignCos,
    };
  });

  // Gently lower start/finish zone for heroic low-altitude harbor launch
  aligned[0].y = 58;
  aligned[1].y = Math.max(56, Math.min(76, aligned[1].y * 0.72));
  aligned[n - 1].y = Math.max(58, Math.min(82, aligned[n - 1].y * 0.75));

  return { points: aligned, archetype, name };
}

function evalClosedSplineWithPoints(points: Vec3[], u: number): Vec3 {
  const n = points.length;
  const wrapped = ((u % 1) + 1) % 1;
  const scaled = wrapped * n;
  const i1 = Math.floor(scaled) % n;
  const localT = scaled - Math.floor(scaled);
  const p0 = points[(i1 - 1 + n) % n];
  const p1 = points[i1];
  const p2 = points[(i1 + 1) % n];
  const p3 = points[(i1 + 2) % n];
  return catmullRom(p0, p1, p2, p3, localT);
}

export function createCircuitTrack(seed = 0): CircuitTrack {
  const { points: ctrlPoints, archetype, name } = buildControlPoints(seed);

  // Dense initial sampling to compute true arc length
  const denseCount = 900;
  const densePos: Vec3[] = [];
  const cumLen: number[] = [0];
  let total = 0;

  for (let i = 0; i <= denseCount; i++) {
    const p = evalClosedSplineWithPoints(ctrlPoints, i / denseCount);
    densePos.push(p);
    if (i > 0) {
      total += vLen(vSub(p, densePos[i - 1]));
      cumLen.push(total);
    }
  }

  // Resample uniformly by arc length
  const uniformPos: Vec3[] = [];
  let cursor = 0;
  for (let i = 0; i < TRACK_SAMPLE_COUNT; i++) {
    const targetS = (i / TRACK_SAMPLE_COUNT) * total;
    while (cursor < denseCount - 1 && cumLen[cursor + 1] < targetS) {
      cursor++;
    }
    const segStart = cumLen[cursor];
    const segEnd = cumLen[cursor + 1];
    const frac = segEnd > segStart ? (targetS - segStart) / (segEnd - segStart) : 0;
    uniformPos.push(vAdd(densePos[cursor], vScale(vSub(densePos[cursor + 1], densePos[cursor]), frac)));
  }

  const worldUp: Vec3 = { x: 0, y: 1, z: 0 };
  const frames: TrackFrame[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < TRACK_SAMPLE_COUNT; i++) {
    const prev = uniformPos[(i - 1 + TRACK_SAMPLE_COUNT) % TRACK_SAMPLE_COUNT];
    const curr = uniformPos[i];
    const next = uniformPos[(i + 1) % TRACK_SAMPLE_COUNT];
    const prev2 = uniformPos[(i - 4 + TRACK_SAMPLE_COUNT) % TRACK_SAMPLE_COUNT];
    const next2 = uniformPos[(i + 4) % TRACK_SAMPLE_COUNT];

    const tangent = vNorm(vSub(next, prev));
    const right = vNorm(vCross(tangent, worldUp));
    const up = vNorm(vCross(right, tangent));

    const tA = vNorm(vSub(curr, prev2));
    const tB = vNorm(vSub(next2, curr));
    const deltaT = vSub(tB, tA);
    const curvature = vDot(deltaT, right);

    const t = i / TRACK_SAMPLE_COUNT;
    const s = t * total;
    const sectorIndex = Math.min(SECTOR_NAMES.length - 1, Math.floor(t * SECTOR_NAMES.length));

    frames.push({ s, t, pos: curr, tangent, right, up, curvature, sectorIndex });

    if (curr.x < minX) minX = curr.x;
    if (curr.x > maxX) maxX = curr.x;
    if (curr.z < minZ) minZ = curr.z;
    if (curr.z > maxZ) maxZ = curr.z;
  }

  // Pad minimap bounds evenly
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const maxSpan = Math.max(spanX, spanZ) * 1.22;
  const centerX = (minX + maxX) * 0.5;
  const centerZ = (minZ + maxZ) * 0.5;
  const bounds = {
    minX: centerX - maxSpan * 0.5,
    maxX: centerX + maxSpan * 0.5,
    minZ: centerZ - maxSpan * 0.5,
    maxZ: centerZ + maxSpan * 0.5,
  };

  const worldToMinimap = (pos: Vec3): MinimapPoint => ({
    x: (pos.x - bounds.minX) / (bounds.maxX - bounds.minX),
    y: (pos.z - bounds.minZ) / (bounds.maxZ - bounds.minZ),
  });

  const minimapPoints: MinimapPoint[] = [];
  for (let i = 0; i < TRACK_SAMPLE_COUNT; i += 4) {
    minimapPoints.push(worldToMinimap(frames[i].pos));
  }
  const startLinePoint = worldToMinimap(frames[0].pos);

  const wrapS = (s: number): number => ((s % total) + total) % total;

  const sampleAtS = (s: number): TrackFrame => {
    const ws = wrapS(s);
    const fIdx = (ws / total) * TRACK_SAMPLE_COUNT;
    const i0 = Math.floor(fIdx) % TRACK_SAMPLE_COUNT;
    const i1 = (i0 + 1) % TRACK_SAMPLE_COUNT;
    const frac = fIdx - Math.floor(fIdx);
    const a = frames[i0];
    const b = frames[i1];

    const tangent = vNorm({
      x: a.tangent.x + (b.tangent.x - a.tangent.x) * frac,
      y: a.tangent.y + (b.tangent.y - a.tangent.y) * frac,
      z: a.tangent.z + (b.tangent.z - a.tangent.z) * frac,
    });
    const right = vNorm(vCross(tangent, worldUp));
    const up = vNorm(vCross(right, tangent));
    return {
      s: ws,
      t: ws / total,
      pos: {
        x: a.pos.x + (b.pos.x - a.pos.x) * frac,
        y: a.pos.y + (b.pos.y - a.pos.y) * frac,
        z: a.pos.z + (b.pos.z - a.pos.z) * frac,
      },
      tangent,
      right,
      up,
      curvature: a.curvature + (b.curvature - a.curvature) * frac,
      sectorIndex: a.sectorIndex,
    };
  };

  // Sculpted race gates around the circuit (seed-randomized offsets for fresh racing lines every time!)
  const rngGates = makeRng(seed ^ 0x9e3779b9);
  const gateDefs: Array<{ t: number; ox: number; oy: number; kind: 'start' | 'boost' | 'checkpoint' }> = [
    { t: 0.0, ox: 0, oy: 0, kind: 'start' },
  ];
  const ringCount = 15;
  for (let i = 1; i <= ringCount; i++) {
    const baseT = i / (ringCount + 1);
    const kind: 'boost' | 'checkpoint' = i % 2 === 1 ? 'boost' : 'checkpoint';
    const ox = seed === 0
      ? Math.sin(i * 1.9) * 14
      : (rngGates() * 2 - 1) * 19;
    const oy = seed === 0
      ? Math.cos(i * 2.3) * 6
      : (rngGates() * 2 - 1) * 7.5;
    gateDefs.push({
      t: baseT,
      ox: i === 1 ? 0 : Math.round(ox * 10) / 10,
      oy: i === 1 ? 0 : Math.round(oy * 10) / 10,
      kind,
    });
  }

  const gates: TrackGate[] = gateDefs.map((def, idx) => ({
    id: idx,
    t: def.t,
    s: def.t * total,
    offsetX: def.ox,
    offsetY: def.oy,
    radius: def.kind === 'start' ? 40 : def.kind === 'boost' ? 19 : 23,
    kind: def.kind,
    sectorIndex: Math.min(SECTOR_NAMES.length - 1, Math.floor(def.t * SECTOR_NAMES.length)),
  }));

  const toWorldPoint = (s: number, offsetX: number, offsetY: number): Vec3 => {
    const f = sampleAtS(s);
    return {
      x: f.pos.x + f.right.x * offsetX + f.up.x * offsetY,
      y: f.pos.y + f.right.y * offsetX + f.up.y * offsetY,
      z: f.pos.z + f.right.z * offsetX + f.up.z * offsetY,
    };
  };

  return {
    seed,
    name,
    archetype: archetype.id,
    frames,
    totalLength: total,
    gates,
    minimapPoints,
    startLinePoint,
    bounds,
    sampleAtS,
    wrapS,
    worldToMinimap,
    toWorldPoint,
  };
}

export const CIRCUIT_TRACK = createCircuitTrack(0);
