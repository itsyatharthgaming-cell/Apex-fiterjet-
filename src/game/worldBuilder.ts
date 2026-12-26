import * as THREE from 'three';
import { BIOME_ORDER, BIOME_PALETTES, type BiomeWeights } from './biomes';
import { CIRCUIT_TRACK, TRACK_HALF_WIDTH, type CircuitTrack } from './track';
import type { ProceduralTexturePack } from './textures';

export interface AnimatedGateVisual {
  id: number;
  kind: 'start' | 'boost' | 'checkpoint';
  group: THREE.Group;
  innerRing: THREE.Mesh;
  outerRing: THREE.Mesh;
  haloRing?: THREE.Mesh;
  pulseMat: THREE.MeshBasicMaterial;
  hitPulse: number;
}

export interface WorldVisuals {
  group: THREE.Group;
  gates: AnimatedGateVisual[];
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  fogColor: THREE.Color;
  hemiSkyColor: THREE.Color;
  hemiGroundColor: THREE.Color;
  keyLightColor: THREE.Color;
  rimLightColor: THREE.Color;
  particleColor: THREE.Color;
  particleRise: number;
  update: (time: number, dt: number, boostFlashGlobal: number) => void;
  applyBiomeBlend: (weights: BiomeWeights, dt: number) => void;
  triggerGatePulse: (gateId: number) => void;
  dispose: () => void;
}

const _cTmp = new THREE.Color();
const _cZenith = new THREE.Color();
const _cMidSky = new THREE.Color();
const _cHorizon = new THREE.Color();
const _cSun = new THREE.Color();
const _cFog = new THREE.Color();
const _cWaterDeep = new THREE.Color();
const _cWaterShallow = new THREE.Color();
const _cHemiSky = new THREE.Color();
const _cHemiGround = new THREE.Color();
const _cKey = new THREE.Color();
const _cRim = new THREE.Color();
const _cCloud = new THREE.Color();
const _cPart = new THREE.Color();

export function buildRaceWorld(
  textures: ProceduralTexturePack,
  isSoftwareGl: boolean,
  track: CircuitTrack = CIRCUIT_TRACK
): WorldVisuals {
  const group = new THREE.Group();
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  // Deterministic PRNG per track seed so scenery stays consistent for every multiplayer player
  let rngState = ((track.seed ^ 0xa53a9e1b) >>> 0) || 1;
  const rand = (): number => {
    rngState = (rngState + 0x6d2b79f5) >>> 0;
    let r = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };

  const trackCenterX = (track.bounds.minX + track.bounds.maxX) * 0.5;
  const trackCenterZ = (track.bounds.minZ + track.bounds.maxZ) * 0.5;
  const trackSpan = Math.max(track.bounds.maxX - track.bounds.minX, track.bounds.maxZ - track.bounds.minZ);

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  // Strict corridor clearance enforcer: pushes any world prop outside the full racing corridor
  // so no jet can ever clip through a skyscraper, cliff, tree, turbine, or bridge pylon.
  const pushOutsideTrack = (
    x: number,
    z: number,
    radius: number,
    extraMargin = 32
  ): { x: number; z: number } => {
    let px = x;
    let pz = z;
    const minDist = TRACK_HALF_WIDTH + radius + extraMargin;
    for (let iter = 0; iter < 5; iter++) {
      let closestDist = Infinity;
      let cx = 0;
      let cz = 0;
      for (let i = 0; i < track.frames.length; i += 2) {
        const f = track.frames[i];
        const dx = px - f.pos.x;
        const dz = pz - f.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < closestDist) {
          closestDist = d;
          cx = f.pos.x;
          cz = f.pos.z;
        }
      }
      if (closestDist >= minDist) break;
      const vx = px - cx;
      const vz = pz - cz;
      const len = Math.hypot(vx, vz) || 1;
      const push = minDist - closestDist + 6;
      px += (vx / len) * push;
      pz += (vz / len) * push;
    }
    return { x: px, z: pz };
  };

  // Warm golden-hour sun positioned low ahead-right of the harbor start straight
  const sunDir = new THREE.Vector3(0.55, 0.24, -0.8).normalize();

  // Dynamic biome color targets
  const sunColor = new THREE.Color(BIOME_PALETTES.harbor.sunColor);
  const fogColor = new THREE.Color(BIOME_PALETTES.harbor.fog);
  const hemiSkyColor = new THREE.Color(BIOME_PALETTES.harbor.hemiSky);
  const hemiGroundColor = new THREE.Color(BIOME_PALETTES.harbor.hemiGround);
  const keyLightColor = new THREE.Color(BIOME_PALETTES.harbor.keyLight);
  const rimLightColor = new THREE.Color(BIOME_PALETTES.harbor.rimLight);
  const particleColor = new THREE.Color(BIOME_PALETTES.harbor.particleColor);
  let particleRise = BIOME_PALETTES.harbor.particleRise;

  // --- 1. Atmospheric Multi-Biome Sky Dome Shader (with Aurora shimmer layer!) ---
  const skyGeo = trackGeo(new THREE.SphereGeometry(3600, 32, 22));
  const skyMat = trackMat(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: sunDir.clone() },
        uZenith: { value: new THREE.Color(BIOME_PALETTES.harbor.zenith) },
        uMidSky: { value: new THREE.Color(BIOME_PALETTES.harbor.midSky) },
        uHorizon: { value: new THREE.Color(BIOME_PALETTES.harbor.horizon) },
        uSunColor: { value: new THREE.Color(BIOME_PALETTES.harbor.sunColor) },
        uAurora: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldPos;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uZenith;
        uniform vec3 uMidSky;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform float uAurora;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 sky = mix(uHorizon, uMidSky, smoothstep(0.0, 0.28, h));
          sky = mix(sky, uZenith, smoothstep(0.22, 0.80, h));

          // Atmospheric Mie sunset scattering band
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float haze = pow(sunDot, 4.0) * 0.56 * (1.0 - h * 0.52);
          float glow = pow(sunDot, 34.0) * 0.72;
          float disc = smoothstep(0.9962, 0.9990, sunDot) * 1.45;
          sky += uSunColor * (haze + glow + disc);

          // High-altitude shimmering aurora ribbons (vivid in forest & volcanic summit)
          if (uAurora > 0.02 && h > 0.08) {
            float wave = sin(dir.x * 5.2 + uTime * 0.55) * cos(dir.z * 4.1 - uTime * 0.35);
            float band = smoothstep(0.18, 0.45, h) * (1.0 - smoothstep(0.45, 0.86, h));
            float curtain = pow(max(0.0, sin(dir.x * 9.0 + dir.z * 6.0 + wave * 3.0 + uTime * 0.4)), 4.0);
            vec3 aCol = mix(vec3(0.18, 0.95, 0.65), vec3(0.95, 0.28, 0.62), smoothstep(-0.3, 0.6, wave));
            sky += aCol * band * curtain * uAurora * 0.52;
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    })
  );
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);

  // --- 2. Volumetric Sunbeam God-Rays radiating softly from the sunset horizon ---
  const rayMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#ffe4a8',
      map: textures.softGlow,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    })
  );
  const rayGroup = new THREE.Group();
  rayGroup.position.copy(sunDir).multiplyScalar(2200);
  rayGroup.lookAt(0, 60, 0);
  const rayGeo = trackGeo(new THREE.PlaneGeometry(360, 2600));
  for (let i = 0; i < 3; i++) {
    const beam = new THREE.Mesh(rayGeo, rayMat);
    beam.rotation.z = (i - 1) * 0.34;
    beam.position.set((i - 1) * 240, -140, -i * 10);
    rayGroup.add(beam);
  }
  group.add(rayGroup);

  // --- 3. Animated Shimmering Multi-Biome Ocean (fragment-shader waves, lightweight mesh) ---
  const oceanGeo = trackGeo(new THREE.PlaneGeometry(7600, 7600, isSoftwareGl ? 1 : 16, isSoftwareGl ? 1 : 16));
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: sunDir.clone() },
        uDeepColor: { value: new THREE.Color(BIOME_PALETTES.harbor.waterDeep) },
        uShallowColor: { value: new THREE.Color(BIOME_PALETTES.harbor.waterShallow) },
        uFogColor: { value: new THREE.Color(BIOME_PALETTES.harbor.fog) },
        uSunColor: { value: new THREE.Color(BIOME_PALETTES.harbor.sunColor) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldPos;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uFogColor;
        uniform vec3 uSunColor;
        void main() {
          vec2 p = vWorldPos.xz * 0.017;
          float w1 = sin(p.x * 2.2 + uTime * 1.05 + sin(p.y * 1.6));
          float w2 = cos(p.y * 2.9 - uTime * 1.3 + cos(p.x * 1.9));
          float w3 = sin((p.x + p.y) * 5.0 + uTime * 1.8);
          float ripple = (w1 + w2) * 0.25 + w3 * 0.12;

          vec3 n = normalize(vec3(ripple * 0.14, 1.0, (w2 - w1) * 0.14));
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 halfVec = normalize(normalize(uSunDir) + viewDir);

          float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.0);
          vec3 water = mix(uDeepColor, uShallowColor, 0.36 + ripple * 0.26 + fresnel * 0.45);

          float spec = pow(max(dot(n, halfVec), 0.0), 108.0) * 1.05;
          float broadSpec = pow(max(dot(n, halfVec), 0.0), 18.0) * 0.16;
          water += uSunColor * (spec + broadSpec);

          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = smoothstep(520.0, 2750.0, dist);
          water = mix(water, uFogColor, fogFactor);
          gl_FragColor = vec4(water, 1.0);
        }
      `,
    })
  );
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.position.y = 0;
  group.add(ocean);

  // --- 4. Futuristic Translucent Sky-Highway Speed Deck & Glowing Edge Rails ---
  const railMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.72,
    })
  );
  const cyanRailMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.62,
    })
  );
  const centerRailMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.22,
    })
  );

  const leftCurvePts: THREE.Vector3[] = [];
  const rightCurvePts: THREE.Vector3[] = [];
  const centerPts: THREE.Vector3[] = [];
  for (let i = 0; i < track.frames.length; i += 3) {
    const f = track.frames[i];
    leftCurvePts.push(
      new THREE.Vector3(
        f.pos.x - f.right.x * (TRACK_HALF_WIDTH + 6) - f.up.x * 20,
        f.pos.y - f.right.y * (TRACK_HALF_WIDTH + 6) - f.up.y * 20,
        f.pos.z - f.right.z * (TRACK_HALF_WIDTH + 6) - f.up.z * 20
      )
    );
    rightCurvePts.push(
      new THREE.Vector3(
        f.pos.x + f.right.x * (TRACK_HALF_WIDTH + 6) - f.up.x * 20,
        f.pos.y + f.right.y * (TRACK_HALF_WIDTH + 6) - f.up.y * 20,
        f.pos.z + f.right.z * (TRACK_HALF_WIDTH + 6) - f.up.z * 20
      )
    );
    centerPts.push(
      new THREE.Vector3(
        f.pos.x - f.up.x * 20,
        f.pos.y - f.up.y * 20,
        f.pos.z - f.up.z * 20
      )
    );
  }
  const leftTube = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(leftCurvePts, true), 180, 1.15, 5, true)),
    railMat
  );
  const rightTube = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rightCurvePts, true), 180, 1.15, 5, true)),
    cyanRailMat
  );
  const centerTube = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(centerPts, true), 180, 0.65, 4, true)),
    centerRailMat
  );
  group.add(leftTube, rightTube, centerTube);

  // Translucent scrolling light-ribbon sky-deck directly beneath the flying corridor for unmistakable track sightlines
  const deckVerts: number[] = [];
  const deckUvs: number[] = [];
  const deckIndices: number[] = [];
  const deckSegs = 180;
  const deckHalfW = TRACK_HALF_WIDTH - 4;
  for (let i = 0; i <= deckSegs; i++) {
    const s = (i / deckSegs) * track.totalLength;
    const f = track.sampleAtS(s);
    const lx = f.pos.x - f.right.x * deckHalfW - f.up.x * 20;
    const ly = f.pos.y - f.right.y * deckHalfW - f.up.y * 20;
    const lz = f.pos.z - f.right.z * deckHalfW - f.up.z * 20;
    const rx = f.pos.x + f.right.x * deckHalfW - f.up.x * 20;
    const ry = f.pos.y + f.right.y * deckHalfW - f.up.y * 20;
    const rz = f.pos.z + f.right.z * deckHalfW - f.up.z * 20;
    deckVerts.push(lx, ly, lz, rx, ry, rz);
    const vCoord = (i / deckSegs) * 28;
    deckUvs.push(0, vCoord, 1, vCoord);
    if (i < deckSegs) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      deckIndices.push(a, c, b, b, c, d);
    }
  }
  const deckGeo = trackGeo(new THREE.BufferGeometry());
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckVerts, 3));
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(deckUvs, 2));
  deckGeo.setIndex(deckIndices);
  deckGeo.computeVertexNormals();
  const deckMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#7dd3fc',
      map: textures.boostChevron,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  group.add(new THREE.Mesh(deckGeo, deckMat));

  // Sequential glowing edge runway fins along both sides of the circuit
  const finGeo = trackGeo(new THREE.BoxGeometry(1.1, 7.5, 2.2));
  const finMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const finCount = Math.floor(track.frames.length / 4) * 2;
  const finInst = new THREE.InstancedMesh(finGeo, finMat, finCount);
  const finDummy = new THREE.Object3D();
  const finCol = new THREE.Color();
  const finLook = new THREE.Vector3();
  let fIdx = 0;
  for (let i = 0; i < track.frames.length && fIdx + 1 < finCount; i += 4) {
    const f = track.frames[i];
    for (const side of [-1, 1]) {
      finDummy.position.set(
        f.pos.x + f.right.x * side * (TRACK_HALF_WIDTH + 6) - f.up.x * 16,
        f.pos.y + f.right.y * side * (TRACK_HALF_WIDTH + 6) - f.up.y * 16,
        f.pos.z + f.right.z * side * (TRACK_HALF_WIDTH + 6) - f.up.z * 16
      );
      finLook.set(
        finDummy.position.x + f.tangent.x * 10,
        finDummy.position.y + f.tangent.y * 10,
        finDummy.position.z + f.tangent.z * 10
      );
      finDummy.lookAt(finLook);
      finDummy.updateMatrix();
      finInst.setMatrixAt(fIdx, finDummy.matrix);
      finCol.set(side < 0 ? '#fbbf24' : '#38bdf8');
      finInst.setColorAt(fIdx, finCol);
      fIdx++;
    }
  }
  finInst.count = fIdx;
  finInst.instanceMatrix.needsUpdate = true;
  if (finInst.instanceColor) finInst.instanceColor.needsUpdate = true;
  finInst.computeBoundingSphere();
  group.add(finInst);

  // Glowing turn chevron beacons flanking corners
  const chevronGeo = trackGeo(new THREE.ConeGeometry(4.6, 12, 3));
  chevronGeo.rotateZ(-Math.PI / 2);
  const chevronMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.85,
    })
  );
  const chevronInst = new THREE.InstancedMesh(chevronGeo, chevronMat, 42);
  const dummy = new THREE.Object3D();
  const matTarget = new THREE.Vector3();
  let cIdx = 0;
  for (let i = 0; i < track.frames.length && cIdx < 42; i += 8) {
    const f = track.frames[i];
    if (Math.abs(f.curvature) < 0.012) continue;
    const outerSign = f.curvature > 0 ? -1 : 1;
    dummy.position.set(
      f.pos.x + f.right.x * outerSign * (TRACK_HALF_WIDTH + 16),
      f.pos.y + f.up.y * 2,
      f.pos.z + f.right.z * outerSign * (TRACK_HALF_WIDTH + 16)
    );
    matTarget.set(
      dummy.position.x + f.tangent.x * 10,
      dummy.position.y + f.tangent.y * 10,
      dummy.position.z + f.tangent.z * 10
    );
    dummy.lookAt(matTarget);
    dummy.scale.setScalar(1.0);
    dummy.updateMatrix();
    chevronInst.setMatrixAt(cIdx++, dummy.matrix);
  }
  chevronInst.count = cIdx;
  chevronInst.instanceMatrix.needsUpdate = true;
  chevronInst.computeBoundingSphere();
  group.add(chevronInst);

  // --- 5. Gyroscopic Multi-Ring Racing Gates ---
  const gateVisuals: AnimatedGateVisual[] = [];
  const boostMatBase = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.94,
  });
  const checkpointMatBase = new THREE.MeshBasicMaterial({
    color: '#f59e0b',
    transparent: true,
    opacity: 0.88,
  });
  const metalFrameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#172235',
      metalness: 0.86,
      roughness: 0.28,
    })
  );
  const bannerMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.checkerBanner,
      roughness: 0.45,
      metalness: 0.18,
      emissive: '#ffffff',
      emissiveMap: textures.checkerBanner,
      emissiveIntensity: 0.25,
    })
  );
  trackMat(boostMatBase);
  trackMat(checkpointMatBase);

  const forwardVec = new THREE.Vector3();

  for (const g of track.gates) {
    const f = track.sampleAtS(g.s);
    const gateGroup = new THREE.Group();
    gateGroup.position.set(
      f.pos.x + f.right.x * g.offsetX + f.up.x * g.offsetY,
      f.pos.y + f.right.y * g.offsetX + f.up.y * g.offsetY,
      f.pos.z + f.right.z * g.offsetX + f.up.z * g.offsetY
    );
    forwardVec.set(f.pos.x + f.tangent.x * 20, f.pos.y + f.tangent.y * 20, f.pos.z + f.tangent.z * 20);
    gateGroup.lookAt(forwardVec);

    const pulseMat = trackMat((g.kind === 'boost' ? boostMatBase : checkpointMatBase).clone());

    if (g.kind === 'start') {
      const outerR = g.radius + 5;
      const outerRing = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(outerR, 2.4, 10, 48)),
        metalFrameMat
      );
      const innerRing = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(g.radius, 1.0, 8, 48)),
        pulseMat
      );
      pulseMat.color.set('#fbbf24');

      const topBanner = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(62, 7.8, 2.8)), bannerMat);
      topBanner.position.set(0, outerR + 3, 0);
      const botBanner = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(50, 3.8, 2.2)), bannerMat);
      botBanner.position.set(0, -outerR + 2, 0);

      for (const side of [-1, 1]) {
        const pylonHeight = g.offsetY + f.pos.y + outerR + 18;
        const pylon = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(5.5, pylonHeight, 5.5)),
          metalFrameMat
        );
        pylon.position.set(side * (outerR + 3), outerR + 10 - pylonHeight * 0.5, 0);
        gateGroup.add(pylon);

        const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(2.8, 10, 10)), pulseMat);
        beacon.position.set(side * (outerR + 3), outerR + 12, 0);
        gateGroup.add(beacon);
      }

      gateGroup.add(outerRing, innerRing, topBanner, botBanner);
      group.add(gateGroup);
      gateVisuals.push({ id: g.id, kind: g.kind, group: gateGroup, innerRing, outerRing, pulseMat, hitPulse: 0 });
    } else {
      const r = g.radius;
      const outerRing = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(r + 2.8, g.kind === 'boost' ? 1.25 : 1.05, 8, g.kind === 'boost' ? 6 : 32)),
        metalFrameMat
      );
      const innerRing = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(r, g.kind === 'boost' ? 0.85 : 0.72, 8, 32)),
        pulseMat
      );
      gateGroup.add(outerRing, innerRing);

      // Extra gyroscopic energy halo ring around boost gates
      let haloRing: THREE.Mesh | undefined;
      if (g.kind === 'boost') {
        haloRing = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(r + 5.2, 0.42, 6, 36)),
          trackMat(
            new THREE.MeshBasicMaterial({
              color: '#fef08a',
              transparent: true,
              opacity: 0.72,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            })
          )
        );
        gateGroup.add(haloRing);

        const chevMat = trackMat(
          new THREE.MeshBasicMaterial({
            map: textures.boostChevron,
            transparent: true,
            opacity: 0.92,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        const chevGeo = trackGeo(new THREE.PlaneGeometry(12, 15));
        for (let k = 0; k < 4; k++) {
          const ang = (k / 4) * Math.PI * 2 + Math.PI / 4;
          const cp = new THREE.Mesh(chevGeo, chevMat);
          cp.position.set(Math.cos(ang) * (r + 5.8), Math.sin(ang) * (r + 5.8), 0);
          cp.rotation.z = ang + Math.PI / 2;
          gateGroup.add(cp);
        }
      }

      group.add(gateGroup);
      gateVisuals.push({
        id: g.id,
        kind: g.kind,
        group: gateGroup,
        innerRing,
        outerRing,
        haloRing,
        pulseMat,
        hitPulse: 0,
      });
    }
  }

  // --- 6. Harbor Glass Skyscraper District (Biome 1: GOLDEN HARBOR) ---
  const towerGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const towerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: textures.glassFacade,
      bumpMap: textures.glassFacadeBump,
      bumpScale: 0.25,
      metalness: 0.72,
      roughness: 0.24,
    })
  );
  const spireGeo = trackGeo(new THREE.CylinderGeometry(0.4, 2.2, 26, 6));
  const roofBeaconMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ff4d4f' }));
  const roofBeaconGeo = trackGeo(new THREE.SphereGeometry(1.7, 8, 8));

  const towerPositions: Array<{ x: number; z: number; w: number; d: number; h: number; spire: boolean }> = [];
  // Frame Sector 1 (Harbor skyline) and Sector 4 return approach with dramatic glass skyscrapers
  for (let i = 0; i < 20; i++) {
    const sectorT = i < 14 ? 0.02 + (i / 14) * 0.25 : 0.84 + ((i - 14) / 6) * 0.14;
    const f = track.sampleAtS(track.totalLength * sectorT);
    const side = i % 2 === 0 ? -1 : 1;
    const lateral = TRACK_HALF_WIDTH + 125 + rand() * 175 + (i % 3) * 35;
    towerPositions.push({
      x: f.pos.x + f.right.x * side * lateral,
      z: f.pos.z + f.right.z * side * lateral,
      w: 46 + rand() * 34,
      d: 44 + rand() * 32,
      h: 135 + rand() * 155,
      spire: i % 2 === 0 || rand() > 0.55,
    });
  }

  const towerInst = new THREE.InstancedMesh(towerGeo, towerMat, towerPositions.length);
  const beaconColor = new THREE.Color();
  for (let i = 0; i < towerPositions.length; i++) {
    const t = towerPositions[i];
    const halfDiag = Math.hypot(t.w, t.d) * 0.5;
    // Enforce guaranteed zero-clipping clearance away from the entire flying corridor
    const safe = pushOutsideTrack(t.x, t.z, halfDiag, 38);
    dummy.position.set(safe.x, t.h * 0.5 - 6, safe.z);
    dummy.rotation.set(0, (i * 0.41) % (Math.PI * 0.5), 0);
    dummy.scale.set(t.w, t.h, t.d);
    dummy.updateMatrix();
    towerInst.setMatrixAt(i, dummy.matrix);
    beaconColor.setHSL(0.58, 0.14, 0.86 + (i % 3) * 0.06);
    towerInst.setColorAt(i, beaconColor);

    if (t.spire) {
      const sp = new THREE.Mesh(spireGeo, metalFrameMat);
      sp.position.set(safe.x, t.h + 5, safe.z);
      group.add(sp);
      const bk = new THREE.Mesh(roofBeaconGeo, roofBeaconMat);
      bk.position.set(safe.x, t.h + 18, safe.z);
      group.add(bk);
    }
  }
  towerInst.instanceMatrix.needsUpdate = true;
  if (towerInst.instanceColor) towerInst.instanceColor.needsUpdate = true;
  towerInst.computeBoundingSphere();
  group.add(towerInst);

  // --- 7. Organic Coastal Ridges & Biome Islands ---
  const cliffGeo = trackGeo(new THREE.IcosahedronGeometry(1, 2));
  {
    const pos = cliffGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ridge =
        Math.sin(x * 4.3 + z * 2.9) * 0.16 +
        Math.cos(z * 5.1 - x * 3.2) * 0.12 +
        Math.sin(y * 6.0) * 0.08;
      if (y < -0.15) {
        pos.setY(i, -0.15);
      } else {
        const taper = 1 - Math.max(0, y) * 0.36;
        pos.setX(i, x * taper + x * ridge);
        pos.setZ(i, z * taper + z * ridge);
        pos.setY(i, Math.pow(Math.max(0, y), 0.76) * (1.06 + ridge * 0.65));
      }
    }
    cliffGeo.computeVertexNormals();
  }
  const cliffMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: textures.cliffAlbedo,
      bumpMap: textures.cliffBump,
      bumpScale: 0.42,
      roughness: 0.94,
      metalness: 0.04,
      flatShading: true,
    })
  );

  const cliffData: Array<{ x: number; z: number; r: number; h: number; tint: string }> = [];
  const biomeCliffTints = [
    ['#3d634d', '#345845', '#385d47'], // Forest peaks
    ['#b55f3c', '#a64d32', '#9e5034'], // Desert mesas
    ['#3f262e', '#2a1c24', '#311e26'], // Volcanic ridges
  ];
  for (let i = 0; i < 13; i++) {
    const tFrac = 0.25 + (i / 13) * 0.68;
    const f = track.sampleAtS(track.totalLength * tFrac);
    const side = i % 2 === 0 ? 1 : -1;
    const r = 135 + rand() * 145;
    const lateral = TRACK_HALF_WIDTH + r + 85 + rand() * 150;
    const bIdx = tFrac < 0.47 ? 0 : tFrac < 0.7 ? 1 : 2;
    const tintList = biomeCliffTints[bIdx];
    cliffData.push({
      x: f.pos.x + f.right.x * side * lateral,
      z: f.pos.z + f.right.z * side * lateral,
      r,
      h: 155 + rand() * 175,
      tint: tintList[i % tintList.length],
    });
  }
  // Dramatic distant horizon silhouettes framing the full track bounds
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + rand() * 0.35;
    const dist = trackSpan * 0.68 + 180 + rand() * 240;
    cliffData.push({
      x: trackCenterX + Math.cos(ang) * dist,
      z: trackCenterZ + Math.sin(ang) * dist,
      r: 360 + rand() * 160,
      h: 310 + rand() * 130,
      tint: ['#46585c', '#7b4330', '#38222d', '#394f4d', '#4c576b', '#4b5266'][i],
    });
  }

  const cliffInst = new THREE.InstancedMesh(cliffGeo, cliffMat, cliffData.length);
  const cCol = new THREE.Color();
  for (let i = 0; i < cliffData.length; i++) {
    const c = cliffData[i];
    // Push mountain peaks strictly outside the racing corridor so cliffs frame the track without clipping
    const safe = pushOutsideTrack(c.x, c.z, c.r * 0.92, 42);
    dummy.position.set(safe.x, -8, safe.z);
    dummy.rotation.set(0, i * 1.13, 0);
    dummy.scale.set(c.r, c.h, c.r * (0.78 + (i % 3) * 0.16));
    dummy.updateMatrix();
    cliffInst.setMatrixAt(i, dummy.matrix);
    cCol.set(c.tint);
    cliffInst.setColorAt(i, cCol);
  }
  cliffInst.instanceMatrix.needsUpdate = true;
  if (cliffInst.instanceColor) cliffInst.instanceColor.needsUpdate = true;
  cliffInst.computeBoundingSphere();
  group.add(cliffInst);

  // --- 8. BIOME 2 LANDMARK: Emerald Pine Forest Canopy Groves (InstancedMesh) ---
  const treeConeGeo = trackGeo(new THREE.ConeGeometry(8.5, 28, 7));
  treeConeGeo.translate(0, 14, 0);
  const treeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#206848',
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true,
    })
  );
  const forestCenters = [0.27, 0.34, 0.41, 0.46].map((tf, idx) => {
    const f = track.sampleAtS(track.totalLength * tf);
    const side = idx % 2 === 0 ? 1 : -1;
    const rad = 68 + (idx % 2) * 52;
    const lat = TRACK_HALF_WIDTH + rad + 65;
    return {
      x: f.pos.x + f.right.x * side * lat,
      z: f.pos.z + f.right.z * side * lat,
      y: 18 + (idx % 3) * 8,
      r: rad,
      n: 16 + (idx % 2) * 10,
    };
  });
  const totalTrees = forestCenters.reduce((sum, fc) => sum + fc.n, 0);
  const treeInst = new THREE.InstancedMesh(treeConeGeo, treeMat, totalTrees);
  let tIdx = 0;
  for (const fc of forestCenters) {
    const safeCenter = pushOutsideTrack(fc.x, fc.z, fc.r * 0.9, 36);
    for (let k = 0; k < fc.n; k++) {
      const ang = (k / fc.n) * Math.PI * 2 + k * 0.7;
      const rad = 18 + ((k * 37) % fc.r);
      const tx = safeCenter.x + Math.cos(ang) * rad;
      const tz = safeCenter.z + Math.sin(ang) * rad;
      const sc = 0.7 + ((k * 17) % 10) * 0.085;
      dummy.position.set(tx, fc.y + (1 - rad / fc.r) * 58, tz);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.set(sc, sc * 1.15, sc);
      dummy.updateMatrix();
      treeInst.setMatrixAt(tIdx, dummy.matrix);
      cCol.setHSL(0.39 + (k % 3) * 0.025, 0.55, 0.25 + (k % 4) * 0.06);
      treeInst.setColorAt(tIdx, cCol);
      tIdx++;
    }
  }
  treeInst.instanceMatrix.needsUpdate = true;
  if (treeInst.instanceColor) treeInst.instanceColor.needsUpdate = true;
  treeInst.computeBoundingSphere();
  group.add(treeInst);

  // --- 9. BIOME 3 LANDMARK: Colossal Crimson Desert Sandstone Arch & Mesas ---
  const desertMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#c25e36',
      roughness: 0.9,
      metalness: 0.05,
      flatShading: true,
    })
  );
  // Natural red-rock canyon arch framing Sector 3 climb (high clear over flight path)
  const archGroup = new THREE.Group();
  const archFrame = track.sampleAtS(track.totalLength * 0.58);
  archGroup.position.set(archFrame.pos.x, 0, archFrame.pos.z);
  const archLook = new THREE.Vector3(
    archFrame.pos.x + archFrame.tangent.x * 20,
    0,
    archFrame.pos.z + archFrame.tangent.z * 20
  );
  archGroup.lookAt(archLook);
  const archSpan = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(132, 22, 8, 28, Math.PI)), desertMat);
  archSpan.position.y = archFrame.pos.y - 32;
  archSpan.scale.set(1.15, 1.0, 1.3);
  archGroup.add(archSpan);
  group.add(archGroup);

  // --- 10. BIOME 4 LANDMARK: Glowing Volcanic Magma Caldera Pool below Sector 4 dive ---
  const lavaMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#ff4818',
      transparent: true,
      opacity: 0.85,
    })
  );
  const lavaFrame = track.sampleAtS(track.totalLength * 0.8);
  const lavaPool = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(185, 32)), lavaMat);
  lavaPool.rotation.x = -Math.PI / 2;
  lavaPool.position.set(lavaFrame.pos.x, 4.5, lavaFrame.pos.z);
  group.add(lavaPool);

  const lavaGlowSprite = new THREE.Sprite(
    trackMat(
      new THREE.SpriteMaterial({
        map: textures.softGlow,
        color: '#ff5226',
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    )
  );
  lavaGlowSprite.position.set(lavaFrame.pos.x, 45, lavaFrame.pos.z);
  lavaGlowSprite.scale.set(520, 260, 1);
  group.add(lavaGlowSprite);

  // --- 11. Animated Offshore Wind Turbines ---
  const turbineRotors: THREE.Group[] = [];
  const turbineMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      roughness: 0.36,
      metalness: 0.22,
    })
  );
  const bladeGeo = trackGeo(new THREE.BoxGeometry(2.8, 36, 0.8));
  bladeGeo.translate(0, 18, 0);
  const mastGeo = trackGeo(new THREE.CylinderGeometry(2.2, 4.2, 130, 8));
  const hubGeo = trackGeo(new THREE.SphereGeometry(3.2, 10, 8));

  const turbineCoords = [0.36, 0.44, 0.51, 0.62, 0.91].map((tf, idx) => {
    const f = track.sampleAtS(track.totalLength * tf);
    const side = idx % 2 === 0 ? 1 : -1;
    const lat = TRACK_HALF_WIDTH + 110 + (idx % 3) * 45;
    return {
      x: f.pos.x + f.right.x * side * lat,
      z: f.pos.z + f.right.z * side * lat,
      y: 0,
    };
  });
  turbineCoords.forEach((tc, idx) => {
    const safe = pushOutsideTrack(tc.x, tc.z, 40, 44);
    const tGroup = new THREE.Group();
    tGroup.position.set(safe.x, tc.y, safe.z);
    tGroup.rotation.y = 0.6 + idx * 0.3;
    const mast = new THREE.Mesh(mastGeo, turbineMat);
    mast.position.y = 65;
    tGroup.add(mast);

    const rotor = new THREE.Group();
    rotor.position.set(0, 130, 3.8);
    rotor.add(new THREE.Mesh(hubGeo, turbineMat));
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(bladeGeo, turbineMat);
      blade.rotation.z = (b / 3) * Math.PI * 2;
      rotor.add(blade);
    }
    rotor.rotation.z = idx * 1.1;
    tGroup.add(rotor);
    turbineRotors.push(rotor);
    group.add(tGroup);
  });

  // --- 12. Iconic Cable-Stayed Suspension Bridge (positioned safely clear of track) ---
  const bridgeGroup = new THREE.Group();
  const bridgeAnchor = track.sampleAtS(track.totalLength * 0.16);
  const safeBridge = pushOutsideTrack(
    bridgeAnchor.pos.x + bridgeAnchor.right.x * 290,
    bridgeAnchor.pos.z + bridgeAnchor.right.z * 290,
    195,
    58
  );
  bridgeGroup.position.set(safeBridge.x, 26, safeBridge.z);
  bridgeGroup.rotation.y = Math.atan2(bridgeAnchor.tangent.x, bridgeAnchor.tangent.z) + 0.35;
  const bridgeDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(420, 4.5, 22)), metalFrameMat);
  bridgeGroup.add(bridgeDeck);
  const deckPylonGeo = trackGeo(new THREE.BoxGeometry(7, 175, 7));
  for (const px of [-105, 105]) {
    for (const pz of [-9, 9]) {
      const p = new THREE.Mesh(deckPylonGeo, turbineMat);
      p.position.set(px, 60, pz);
      bridgeGroup.add(p);
    }
    const cross = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6, 5, 20)), turbineMat);
    cross.position.set(px, 125, 0);
    bridgeGroup.add(cross);
  }
  group.add(bridgeGroup);

  // --- 13. Floating Spectator Airships ---
  const airships: Array<{ group: THREE.Group; baseY: number; phase: number }> = [];
  const blimpBodyGeo = trackGeo(new THREE.SphereGeometry(12, 16, 12));
  const blimpMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.42, metalness: 0.16 }));
  const blimpStripeMat = trackMat(new THREE.MeshBasicMaterial({ color: '#f59e0b' }));
  const blimpA = track.sampleAtS(track.totalLength * 0.1);
  const blimpB = track.sampleAtS(track.totalLength * 0.72);
  [
    { x: blimpA.pos.x - blimpA.right.x * 130, y: Math.max(150, blimpA.pos.y + 88), z: blimpA.pos.z - blimpA.right.z * 130, rot: 0.25 },
    { x: blimpB.pos.x + blimpB.right.x * 145, y: Math.max(210, blimpB.pos.y + 92), z: blimpB.pos.z + blimpB.right.z * 145, rot: -1.1 },
  ].forEach((bp, idx) => {
    const bg = new THREE.Group();
    bg.position.set(bp.x, bp.y, bp.z);
    bg.rotation.y = bp.rot;
    const hull = new THREE.Mesh(blimpBodyGeo, blimpMat);
    hull.scale.set(1.0, 0.9, 3.2);
    const band = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(11.6, 1.1, 8, 24)), blimpStripeMat);
    const gondola = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4, 3, 9)), metalFrameMat);
    gondola.position.y = -11.5;
    bg.add(hull, band, gondola);
    group.add(bg);
    airships.push({ group: bg, baseY: bp.y, phase: idx * 2.1 });
  });

  // --- 14. Track-Hugging Billowing Cloud Highway + Sky Dome Clouds (3 shared materials for fast GPU batching!) ---
  const skyCloudMat = trackMat(
    new THREE.SpriteMaterial({
      map: textures.cloudPuff,
      color: '#fff1e2',
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      fog: true,
    })
  );
  const underCloudMat = trackMat(
    new THREE.SpriteMaterial({
      map: textures.cloudPuff,
      color: '#fff6ec',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      fog: true,
    })
  );
  const bankCloudMat = trackMat(
    new THREE.SpriteMaterial({
      map: textures.cloudPuff,
      color: '#fff2e0',
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      fog: true,
    })
  );
  const cloudMats: THREE.SpriteMaterial[] = [skyCloudMat, underCloudMat, bankCloudMat];

  // High horizon cloud layer
  const cloudCount = 26;
  for (let i = 0; i < cloudCount; i++) {
    const angle = (i / cloudCount) * Math.PI * 2 + (i % 5) * 0.17;
    const dist = 680 + (i % 5) * 290 + ((i * 83) % 340);
    const cx = Math.cos(angle) * dist + trackCenterX;
    const cz = Math.sin(angle) * dist + trackCenterZ;
    const cy = 235 + (i % 4) * 62 + Math.sin(i * 1.7) * 28;
    const sp = new THREE.Sprite(skyCloudMat);
    sp.position.set(cx, cy, cz);
    sp.scale.set(360 + (i % 3) * 140, 120 + (i % 3) * 38, 1);
    group.add(sp);
  }

  // Lush track-framing cloud banks beneath & flanking the sky circuit with far lower overdraw
  const trackCloudStep = 15;
  for (let i = 0; i < track.frames.length; i += trackCloudStep) {
    const f = track.frames[i];
    const side = (i / trackCloudStep) % 2 === 0 ? -1 : 1;
    const underCloud = new THREE.Sprite(underCloudMat);
    underCloud.position.set(
      f.pos.x + f.right.x * side * 14 - f.up.x * 38,
      Math.max(18, f.pos.y + f.right.y * side * 14 - f.up.y * 38),
      f.pos.z + f.right.z * side * 14 - f.up.z * 38
    );
    underCloud.scale.set(175 + (i % 3) * 36, 58 + (i % 2) * 16, 1);
    group.add(underCloud);

    if (i % (trackCloudStep * 2) === 0) {
      const bankCloud = new THREE.Sprite(bankCloudMat);
      const bankOffset = side * (TRACK_HALF_WIDTH + 68);
      bankCloud.position.set(
        f.pos.x + f.right.x * bankOffset - f.up.x * 18,
        Math.max(24, f.pos.y + f.right.y * bankOffset - f.up.y * 18),
        f.pos.z + f.right.z * bankOffset - f.up.z * 18
      );
      bankCloud.scale.set(150, 60, 1);
      group.add(bankCloud);
    }
  }

  // --- 15. Colossal Rotating Celestial Orbital Mega-Ring (Jaw-Dropping Landmark!) ---
  const orbitalGroup = new THREE.Group();
  orbitalGroup.position.set(trackCenterX, 560, trackCenterZ);
  orbitalGroup.rotation.set(0.55, 0.22, -0.18);
  const orbOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  const orbInnerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  const orbOuter = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(920, 6.5, 6, 96)), orbOuterMat);
  const orbInner = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(760, 4.2, 6, 84)), orbInnerMat);
  orbitalGroup.add(orbOuter, orbInner);
  // Glowing plasma energy nodes spaced around the orbital ring
  const orbNodeGeo = trackGeo(new THREE.SphereGeometry(14, 10, 8));
  for (let n = 0; n < 8; n++) {
    const ang = (n / 8) * Math.PI * 2;
    const node = new THREE.Mesh(orbNodeGeo, n % 2 === 0 ? orbOuterMat : orbInnerMat);
    node.position.set(Math.cos(ang) * 920, Math.sin(ang) * 920, 0);
    orbOuter.add(node);
  }
  group.add(orbitalGroup);

  // --- 16. Sky Lightning Storm Arcs (Jagged Additive Bolts over the Horizon!) ---
  const boltMat = trackMat(
    new THREE.LineBasicMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  const bolts: Array<{ line: THREE.Line; timer: number; nextFlash: number }> = [];
  for (let b = 0; b < 3; b++) {
    const pts: THREE.Vector3[] = [];
    const baseAngle = -0.9 + b * 1.15;
    const bx = Math.cos(baseAngle) * 1450 + trackCenterX;
    const bz = Math.sin(baseAngle) * 1450 + trackCenterZ;
    let cx = bx;
    let cz = bz;
    for (let s = 0; s <= 9; s++) {
      const y = 780 - s * 82;
      if (s > 0) {
        cx += (Math.sin(s * 5.7 + b * 3.1) * 58);
        cz += (Math.cos(s * 4.3 + b * 1.9) * 58);
      }
      pts.push(new THREE.Vector3(cx, y, cz));
    }
    const bGeo = trackGeo(new THREE.BufferGeometry().setFromPoints(pts));
    const bLine = new THREE.Line(bGeo, boltMat);
    bLine.visible = false;
    group.add(bLine);
    bolts.push({ line: bLine, timer: 0, nextFlash: 1.8 + b * 2.4 });
  }

  // --- 17. Blazing Sky Meteor Comets Streaking Overhead ---
  const cometGeo = trackGeo(new THREE.CylinderGeometry(0.6, 5.2, 165, 6));
  cometGeo.rotateZ(Math.PI / 2);
  const cometMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  const comets: Array<{ mesh: THREE.Mesh; phase: number; speed: number; radius: number; height: number }> = [];
  for (let c = 0; c < 5; c++) {
    const mesh = new THREE.Mesh(cometGeo, cometMat);
    group.add(mesh);
    comets.push({
      mesh,
      phase: c * 1.35,
      speed: 0.16 + c * 0.035,
      radius: 1350 + c * 190,
      height: 540 + (c % 3) * 140,
    });
  }

  // --- 18. Distant Sun Flare Sprite ---
  const sunSpriteMat = trackMat(
    new THREE.SpriteMaterial({
      map: textures.softGlow,
      color: '#ffecd1',
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  const sunSprite = new THREE.Sprite(sunSpriteMat);
  sunSprite.position.copy(sunDir).multiplyScalar(2800);
  sunSprite.scale.set(660, 660, 1);
  group.add(sunSprite);

  const applyBiomeBlend = (bw: BiomeWeights, dt: number) => {
    _cZenith.setRGB(0, 0, 0);
    _cMidSky.setRGB(0, 0, 0);
    _cHorizon.setRGB(0, 0, 0);
    _cSun.setRGB(0, 0, 0);
    _cFog.setRGB(0, 0, 0);
    _cWaterDeep.setRGB(0, 0, 0);
    _cWaterShallow.setRGB(0, 0, 0);
    _cHemiSky.setRGB(0, 0, 0);
    _cHemiGround.setRGB(0, 0, 0);
    _cKey.setRGB(0, 0, 0);
    _cRim.setRGB(0, 0, 0);
    _cCloud.setRGB(0, 0, 0);
    _cPart.setRGB(0, 0, 0);
    let rise = 0;

    for (const id of BIOME_ORDER) {
      const w = bw.weights[id];
      if (w <= 0.0001) continue;
      const p = BIOME_PALETTES[id];
      _cZenith.add(_cTmp.set(p.zenith).multiplyScalar(w));
      _cMidSky.add(_cTmp.set(p.midSky).multiplyScalar(w));
      _cHorizon.add(_cTmp.set(p.horizon).multiplyScalar(w));
      _cSun.add(_cTmp.set(p.sunColor).multiplyScalar(w));
      _cFog.add(_cTmp.set(p.fog).multiplyScalar(w));
      _cWaterDeep.add(_cTmp.set(p.waterDeep).multiplyScalar(w));
      _cWaterShallow.add(_cTmp.set(p.waterShallow).multiplyScalar(w));
      _cHemiSky.add(_cTmp.set(p.hemiSky).multiplyScalar(w));
      _cHemiGround.add(_cTmp.set(p.hemiGround).multiplyScalar(w));
      _cKey.add(_cTmp.set(p.keyLight).multiplyScalar(w));
      _cRim.add(_cTmp.set(p.rimLight).multiplyScalar(w));
      _cCloud.add(_cTmp.set(p.cloudTint).multiplyScalar(w));
      _cPart.add(_cTmp.set(p.particleColor).multiplyScalar(w));
      rise += p.particleRise * w;
    }

    const dampK = 1 - Math.exp(-3.6 * dt);
    skyMat.uniforms.uZenith.value.lerp(_cZenith, dampK);
    skyMat.uniforms.uMidSky.value.lerp(_cMidSky, dampK);
    skyMat.uniforms.uHorizon.value.lerp(_cHorizon, dampK);
    skyMat.uniforms.uSunColor.value.lerp(_cSun, dampK);
    const auroraTarget = Math.min(1, bw.weights.volcano * 1.1 + bw.weights.forest * 0.5);
    skyMat.uniforms.uAurora.value += (auroraTarget - skyMat.uniforms.uAurora.value) * dampK;

    oceanMat.uniforms.uDeepColor.value.lerp(_cWaterDeep, dampK);
    oceanMat.uniforms.uShallowColor.value.lerp(_cWaterShallow, dampK);
    oceanMat.uniforms.uFogColor.value.lerp(_cFog, dampK);
    oceanMat.uniforms.uSunColor.value.lerp(_cSun, dampK);

    sunColor.lerp(_cSun, dampK);
    fogColor.lerp(_cFog, dampK);
    hemiSkyColor.lerp(_cHemiSky, dampK);
    hemiGroundColor.lerp(_cHemiGround, dampK);
    keyLightColor.lerp(_cKey, dampK);
    rimLightColor.lerp(_cRim, dampK);
    particleColor.lerp(_cPart, dampK);
    particleRise += (rise - particleRise) * dampK;

    sunSpriteMat.color.copy(sunColor);
    rayMat.color.copy(sunColor);
    for (let i = 0; i < cloudMats.length; i++) {
      cloudMats[i].color.lerp(_cCloud, dampK);
    }
  };

  const triggerGatePulse = (gateId: number) => {
    const gv = gateVisuals.find((g) => g.id === gateId);
    if (gv) gv.hitPulse = 1.0;
  };

  const update = (time: number, dt: number, boostFlashGlobal: number) => {
    skyMat.uniforms.uTime.value = time;
    oceanMat.uniforms.uTime.value = time;
    textures.boostChevron.offset.y = -time * 1.6;

    // Gentle lava caldera pulse
    lavaMat.opacity = 0.72 + Math.sin(time * 2.8) * 0.16;
    lavaGlowSprite.material.opacity = 0.42 + Math.sin(time * 2.2) * 0.16;

    // Subtle feathered god-ray breathing
    rayMat.opacity = 0.14 + Math.sin(time * 0.7) * 0.03 + boostFlashGlobal * 0.06;

    // Spin celestial orbital mega-ring & counter-rotate inner energy halo
    orbOuter.rotation.z = time * 0.085;
    orbInner.rotation.z = -time * 0.14;
    orbInner.rotation.x = Math.sin(time * 0.18) * 0.25;

    // Trigger dramatic horizon lightning flashes
    let anyBolt = false;
    for (const b of bolts) {
      b.nextFlash -= dt;
      if (b.nextFlash <= 0) {
        b.timer = 0.22;
        b.nextFlash = 3.2 + Math.random() * 4.5;
      }
      if (b.timer > 0) {
        b.timer -= dt;
        b.line.visible = true;
        anyBolt = true;
      } else {
        b.line.visible = false;
      }
    }
    boltMat.opacity = anyBolt ? 0.92 : 0;

    // Blaze shooting star comets across the upper sky dome
    for (const cm of comets) {
      const ang = time * cm.speed + cm.phase;
      cm.mesh.position.set(
        Math.cos(ang) * cm.radius + 260,
        cm.height + Math.sin(ang * 2) * 85,
        Math.sin(ang) * cm.radius - 260
      );
      cm.mesh.rotation.y = -ang + Math.PI * 0.5;
      cm.mesh.rotation.z = -0.18;
    }

    for (let i = 0; i < turbineRotors.length; i++) {
      turbineRotors[i].rotation.z += dt * (0.78 + (i % 3) * 0.14);
    }

    for (const ship of airships) {
      ship.group.position.y = ship.baseY + Math.sin(time * 0.45 + ship.phase) * 4.5;
    }

    for (let i = 0; i < gateVisuals.length; i++) {
      const gv = gateVisuals[i];
      gv.hitPulse = Math.max(0, gv.hitPulse - dt * 2.4);
      const pulse = 1 + Math.sin(time * 4.0 + i * 0.7) * 0.035 + gv.hitPulse * 0.2;
      gv.innerRing.scale.setScalar(pulse);
      if (gv.kind === 'boost') {
        gv.outerRing.rotation.z = time * 1.15 + i;
        if (gv.haloRing) {
          gv.haloRing.rotation.z = -time * 1.7 + i;
          gv.haloRing.scale.setScalar(1 + Math.sin(time * 6 + i) * 0.06 + gv.hitPulse * 0.25);
        }
      } else if (gv.kind === 'checkpoint') {
        gv.innerRing.rotation.z = -time * 0.6 + i;
      }
      gv.pulseMat.opacity = Math.min(1, 0.78 + Math.sin(time * 5 + i) * 0.15 + gv.hitPulse * 0.25 + boostFlashGlobal * 0.1);
    }
  };

  const dispose = () => {
    for (const g of disposableGeos) g.dispose();
    for (const m of disposableMats) m.dispose();
  };

  return {
    group,
    gates: gateVisuals,
    sunDir,
    sunColor,
    fogColor,
    hemiSkyColor,
    hemiGroundColor,
    keyLightColor,
    rimLightColor,
    particleColor,
    particleRise,
    update,
    applyBiomeBlend,
    triggerGatePulse,
    dispose,
  };
}
