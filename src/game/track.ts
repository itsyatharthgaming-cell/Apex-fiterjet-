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
  frames: TrackFrame[];
  totalLength: number;
  gates: TrackGate[];
  minimapPoints: MinimapPoint[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  sampleAtS: (s: number) => TrackFrame;
  wrapS: (s: number) => number;
  worldToMinimap: (pos: Vec3) => MinimapPoint;
  toWorldPoint: (s: number, offsetX: number, offsetY: number) => Vec3;
}

function createCircuitTrack(): CircuitTrack {
  // Dense initial sampling to compute true arc length
  const denseCount = 900;
  const densePos: Vec3[] = [];
  const cumLen: number[] = [0];
  let total = 0;

  for (let i = 0; i <= denseCount; i++) {
    const p = evalClosedSpline(i / denseCount);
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
  const maxSpan = Math.max(spanX, spanZ) * 1.18;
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

  // Sculpted race gates around the circuit
  const gateDefs: Array<{ t: number; ox: number; oy: number; kind: 'start' | 'boost' | 'checkpoint' }> = [
    { t: 0.0, ox: 0, oy: 0, kind: 'start' },
    { t: 0.055, ox: 0, oy: 0, kind: 'boost' },
    { t: 0.115, ox: -14, oy: 4, kind: 'checkpoint' },
    { t: 0.175, ox: 15, oy: 6, kind: 'boost' },
    { t: 0.24, ox: 6, oy: 0, kind: 'checkpoint' },
    { t: 0.305, ox: -12, oy: -4, kind: 'boost' },
    { t: 0.37, ox: 12, oy: 6, kind: 'checkpoint' },
    { t: 0.435, ox: 0, oy: -5, kind: 'boost' },
    { t: 0.5, ox: 16, oy: 2, kind: 'checkpoint' },
    { t: 0.565, ox: -10, oy: -6, kind: 'boost' },
    { t: 0.63, ox: 8, oy: 8, kind: 'checkpoint' },
    { t: 0.695, ox: 0, oy: 6, kind: 'boost' },
    { t: 0.76, ox: -14, oy: 2, kind: 'checkpoint' },
    { t: 0.825, ox: 10, oy: -5, kind: 'boost' },
    { t: 0.89, ox: -8, oy: 0, kind: 'checkpoint' },
    { t: 0.945, ox: 0, oy: -2, kind: 'boost' },
  ];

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
    frames,
    totalLength: total,
    gates,
    minimapPoints,
    bounds,
    sampleAtS,
    wrapS,
    worldToMinimap,
    toWorldPoint,
  };
}

export const CIRCUIT_TRACK = createCircuitTrack();
