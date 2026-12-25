import type { BiomeId } from './types';

export interface BiomePalette {
  id: BiomeId;
  name: string;
  accentHex: string;
  bannerTone: 'gold' | 'cyan' | 'emerald' | 'red';
  zenith: string;
  midSky: string;
  horizon: string;
  sunColor: string;
  fog: string;
  waterDeep: string;
  waterShallow: string;
  hemiSky: string;
  hemiGround: string;
  keyLight: string;
  rimLight: string;
  cloudTint: string;
  particleColor: string;
  particleRise: number; // vertical drift velocity
}

export const BIOME_PALETTES: Record<BiomeId, BiomePalette> = {
  harbor: {
    id: 'harbor',
    name: 'GOLDEN HARBOR',
    accentHex: '#fbbf24',
    bannerTone: 'gold',
    zenith: '#102b54',
    midSky: '#3b7bb8',
    horizon: '#f7a560',
    sunColor: '#fff1c2',
    fog: '#dfa172',
    waterDeep: '#09243f',
    waterShallow: '#146285',
    hemiSky: '#8bc5ff',
    hemiGround: '#7a5234',
    keyLight: '#ffe0b0',
    rimLight: '#7dd3fc',
    cloudTint: '#fff0dd',
    particleColor: '#fef3c7',
    particleRise: 3.5,
  },
  forest: {
    id: 'forest',
    name: 'EMERALD FOREST',
    accentHex: '#34d399',
    bannerTone: 'emerald',
    zenith: '#0c353d',
    midSky: '#1e6e68',
    horizon: '#8ed6b5',
    sunColor: '#e6ffe8',
    fog: '#67ab91',
    waterDeep: '#062c2d',
    waterShallow: '#157063',
    hemiSky: '#98f0cf',
    hemiGround: '#24422a',
    keyLight: '#ecffd6',
    rimLight: '#6ee7b7',
    cloudTint: '#e3f9ec',
    particleColor: '#a7f3d0',
    particleRise: 5.5,
  },
  desert: {
    id: 'desert',
    name: 'CRIMSON DESERT',
    accentHex: '#fb923c',
    bannerTone: 'gold',
    zenith: '#3b1c2e',
    midSky: '#b55635',
    horizon: '#ffc478',
    sunColor: '#fff3c4',
    fog: '#d9834c',
    waterDeep: '#4a2315',
    waterShallow: '#a15830',
    hemiSky: '#ffd08e',
    hemiGround: '#78341c',
    keyLight: '#ffd28a',
    rimLight: '#fdba74',
    cloudTint: '#ffe3bd',
    particleColor: '#fed7aa',
    particleRise: 1.5,
  },
  volcano: {
    id: 'volcano',
    name: 'VOLCANIC SUMMIT',
    accentHex: '#fb7185',
    bannerTone: 'red',
    zenith: '#160c2b',
    midSky: '#5c1a3a',
    horizon: '#ff5d38',
    sunColor: '#ffd2a6',
    fog: '#8c2d2e',
    waterDeep: '#1d0a16',
    waterShallow: '#8a2319',
    hemiSky: '#ff9080',
    hemiGround: '#4a1410',
    keyLight: '#ffad7a',
    rimLight: '#c084fc',
    cloudTint: '#ffb9a6',
    particleColor: '#ff7847',
    particleRise: 18.0,
  },
};

export const BIOME_ORDER: BiomeId[] = ['harbor', 'forest', 'desert', 'volcano'];

export interface BiomeWeights {
  dominant: BiomeId;
  secondary: BiomeId;
  blend: number; // 0..1 interpolation toward secondary
  weights: Record<BiomeId, number>;
}

/**
 * Computes seamless biome transitions driven primarily by altitude climbing upward
 * AND lap track position so climbing into the sky literally morphs the world from
 * Golden Harbor -> Emerald Forest -> Crimson Desert -> Volcanic Summit!
 */
export function computeBiomeState(trackT: number, altitudeY: number): BiomeWeights {
  // Combine circuit position with altitude lift so flying upward accelerates biome shifts
  const normT = ((trackT % 1) + 1) % 1;
  const altFactor = Math.max(0, Math.min(1, (altitudeY - 52) / 145));

  // Shift phase so the Harbor Straight (normT ~ 0.92..0.16) stays cleanly inside GOLDEN HARBOR
  // while advancing along the circuit or climbing upward morphs through Forest -> Desert -> Volcano.
  const shiftedT = (normT + 0.08) % 1;
  const continuous = (shiftedT * 4.0 + altFactor * 0.65) % 4;
  const idx0 = Math.floor(continuous) % 4;
  const idx1 = (idx0 + 1) % 4;
  const frac = continuous - Math.floor(continuous);
  // Smoothstep for cinematic cross-fading with held plateaus inside each biome
  const smooth = frac < 0.28 ? 0 : frac > 0.72 ? 1 : (frac - 0.28) / 0.44;
  const eased = smooth * smooth * (3 - 2 * smooth);

  const weights: Record<BiomeId, number> = {
    harbor: 0,
    forest: 0,
    desert: 0,
    volcano: 0,
  };
  const b0 = BIOME_ORDER[idx0];
  const b1 = BIOME_ORDER[idx1];
  weights[b0] = 1 - eased;
  weights[b1] = eased;

  const dominant = eased > 0.5 ? b1 : b0;
  const secondary = eased > 0.5 ? b0 : b1;
  return {
    dominant,
    secondary,
    blend: eased,
    weights,
  };
}
