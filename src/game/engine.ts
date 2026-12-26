import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RaceAudioEngine } from './audio';
import { BIOME_PALETTES, computeBiomeState } from './biomes';
import { createFighterJet, type FighterJetRig } from './jetModel';
import {
  BARREL_ROLL_COOLDOWN,
  buildStandings,
  createRaceSim,
  getPlayerRacer,
  getSectorName,
  resetRace,
  setPlayerLivery,
  speedToKmh,
  speedToMach,
  stepRaceSim,
  syncRacerWorldTransform,
  TOTAL_LAPS,
  type RaceSimState,
} from './raceSim';
import type { MpPeerTelemetry, MpRoomState } from './multiplayerTypes';
import { createProceduralTextures, type ProceduralTexturePack } from './textures';
import { createCircuitTrack, generateTrackSeed, type CircuitTrack } from './track';
import samayBadge from '../assets/images/samay_pilot_badge_1798119131514.jpg';
import amitabhBadge from '../assets/images/amitabh_pilot_badge_1798119149189.jpg';
import {
  getLiveryPreset,
  type BiomeId,
  type CalloutCard,
  type CameraMode,
  type GamePhase,
  type HudSnapshot,
  type LiveryId,
  type MinimapJetPoint,
  type ProjectedRivalTag,
  type RaceFinishStats,
  type RaceInput,
} from './types';
import { buildRaceWorld, type WorldVisuals } from './worldBuilder';

const BEST_TIME_STORAGE_KEY = 'mach_four_best_race_time_v1';
const LIVERY_STORAGE_KEY = 'mach_four_livery_v1';

// Module-level scratch objects (Zero GC inside render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _vForward = new THREE.Vector3();
const _vUp = new THREE.Vector3();
const _vRight = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const _q1 = new THREE.Quaternion();
const _qBank = new THREE.Quaternion();
const _qPitch = new THREE.Quaternion();
const _qBarrel = new THREE.Quaternion();
const _axisZ = new THREE.Vector3(0, 0, 1);
const _axisX = new THREE.Vector3(1, 0, 0);
const _color = new THREE.Color();
const _dummy = new THREE.Object3D();

const TRAIL_CAPACITY = 200;
const PARTICLE_CAPACITY = 96;
const STREAK_CAPACITY = 54;
const WEATHER_CAPACITY = 72;
const SHOCKWAVE_CAPACITY = 6;

interface ShockwaveRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
  maxScale: number;
}

interface WeatherMote {
  x: number;
  y: number;
  z: number;
  drift: number;
  scale: number;
}

interface TrailParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  scale: number;
  color: THREE.Color;
}

interface BurstParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  scale: number;
  color: THREE.Color;
}

interface SpeedStreak {
  x: number;
  y: number;
  z: number;
  speed: number;
  len: number;
}

export interface RaceEngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onFinish: (stats: RaceFinishStats) => void;
  onPhaseChange: (phase: GamePhase) => void;
  onCameraChange?: (mode: CameraMode) => void;
}

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class MachFourEngine {
  private container: HTMLElement;
  private callbacks: RaceEngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private textures: ProceduralTexturePack;
  private world: WorldVisuals;
  private track: CircuitTrack;
  private audio: RaceAudioEngine;
  private sim: RaceSimState;
  private jets = new Map<string, FighterJetRig>();

  // Pooled InstancedMesh VFX
  private trailMesh: THREE.InstancedMesh;
  private trails: TrailParticle[] = [];
  private trailCursor = 0;
  private trailSpawnAccum = 0;

  private particleMesh: THREE.InstancedMesh;
  private particles: BurstParticle[] = [];
  private particleCursor = 0;

  private streakMesh: THREE.InstancedMesh;
  private streaks: SpeedStreak[] = [];

  private weatherMesh: THREE.InstancedMesh;
  private weatherMotes: WeatherMote[] = [];
  private shockwaves: ShockwaveRing[] = [];
  private shockCursor = 0;

  // Dynamic biome lighting refs
  private hemiLight: THREE.HemisphereLight;
  private sunKeyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private currentBiomeId: BiomeId = 'harbor';

  private draftRingMesh: THREE.Mesh;

  // Camera & Juice state
  private cameraMode: CameraMode = 'TAIL';
  private camPos = new THREE.Vector3(0, 66, -15);
  private camLook = new THREE.Vector3(0, 60, -120);
  private camBank = 0;
  private trauma = 0;
  private globalBoostFlash = 0;
  private elapsedClock = 0;
  private lastHudPush = 0;
  private lastTimeMs = 0;
  private frameId = 0;
  private disposed = false;

  // Transient banner state
  private bannerText: string | null = null;
  private bannerTone: 'gold' | 'cyan' | 'emerald' | 'red' = 'gold';
  private bannerTimer = 0;
  private bannerSeq = 0;

  // Ring-triggered celebrity radio callout state (fires every 3rd yellow / 3rd blue ring)
  private callout: CalloutCard | null = null;
  private calloutTimer = 0;
  private calloutSeq = 0;
  private samayLineIdx = 0;
  private amitabhLineIdx = 0;
  private yellowRingCount = 0;
  private blueRingCount = 0;

  // Input state (continuous held + edge-triggered + multi-touch external)
  private keys = new Set<string>();
  private pendingRollLeft = false;
  private pendingRollRight = false;
  private touchSteerX = 0;
  private touchSteerY = 0;
  private touchBoost = false;
  private touchBrake = false;
  private bestRaceTime: number | null = null;

  // Live room-code multiplayer state
  private mpActive = false;
  private mpYourSlot = 0;
  private mpStateSendAccum = 0;
  private remotePeers = new Map<number, MpPeerTelemetry>();
  private mpOnLocalState: ((state: Omit<MpPeerTelemetry, 'id' | 'slot'>) => void) | null = null;
  private mpOnLocalFinish: (() => void) | null = null;

  constructor(container: HTMLElement, callbacks: RaceEngineCallbacks, autostart = false) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.audio = new RaceAudioEngine();

    // Load persisted best race time & livery
    try {
      const savedBest = localStorage.getItem(BEST_TIME_STORAGE_KEY);
      if (savedBest) {
        const num = parseFloat(savedBest);
        if (Number.isFinite(num) && num > 10) this.bestRaceTime = num;
      }
    } catch {
      // ignore storage failure
    }

    let initialLivery: LiveryId = 'apex_gold';
    try {
      const savedLiv = localStorage.getItem(LIVERY_STORAGE_KEY) as LiveryId | null;
      if (savedLiv && getLiveryPreset(savedLiv).id === savedLiv) {
        initialLivery = savedLiv;
      }
    } catch {
      // ignore
    }

    this.track = createCircuitTrack(generateTrackSeed());
    this.sim = createRaceSim(initialLivery, this.track);

    // Modern Three.js WebGLRenderer with software-WebGL guard
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    // Preload small optimized portrait badges once so callouts pop instantaneously
    const pre1 = new Image();
    pre1.src = samayBadge;
    const pre2 = new Image();
    pre2.src = amitabhBadge;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('data-testid', 'race-canvas');
    container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#df9f74');
    this.scene.fog = new THREE.Fog('#df9f74', 520, 2900);

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(this.getResponsiveBaseFov(aspect), aspect, 0.5, 4500);

    // Mandatory RoomEnvironment studio reflections for metallic stealth jets & glossy canopies
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Procedural PBR textures
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());

    // Build procedural coastal canyon racing circuit world
    this.world = buildRaceWorld(this.textures, this.isSoftwareGl, this.track);
    this.scene.add(this.world.group);

    // Balanced warm/cool 3-point lighting rig (dynamically morphs with altitude biome!)
    this.hemiLight = new THREE.HemisphereLight('#8bc5ff', '#7a5234', 0.96);
    this.scene.add(this.hemiLight);

    this.sunKeyLight = new THREE.DirectionalLight('#ffe0b0', 2.35);
    this.sunKeyLight.position.copy(this.world.sunDir).multiplyScalar(650);
    if (!this.isSoftwareGl) {
      this.sunKeyLight.castShadow = true;
      this.sunKeyLight.shadow.mapSize.set(1024, 1024);
      this.sunKeyLight.shadow.camera.left = -160;
      this.sunKeyLight.shadow.camera.right = 160;
      this.sunKeyLight.shadow.camera.top = 160;
      this.sunKeyLight.shadow.camera.bottom = -160;
      this.sunKeyLight.shadow.camera.near = 100;
      this.sunKeyLight.shadow.camera.far = 1400;
      this.sunKeyLight.shadow.bias = -0.0005;
      this.sunKeyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(this.sunKeyLight);

    this.rimLight = new THREE.DirectionalLight('#7dd3fc', 1.05);
    this.rimLight.position.set(-220, 260, 420);
    this.scene.add(this.rimLight);

    // Build 4 composite 5th-gen Stealth Fighter Jets
    for (const r of this.sim.racers) {
      const rig = createFighterJet(r.liveryId, this.textures, this.isSoftwareGl);
      this.jets.set(r.id, rig);
      this.scene.add(rig.root);
    }

    // Pooled wingtip contrails (InstancedMesh)
    const trailGeo = new THREE.SphereGeometry(0.45, 6, 5);
    const trailMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.trailMesh = new THREE.InstancedMesh(trailGeo, trailMat, TRAIL_CAPACITY);
    this.trailMesh.frustumCulled = false;
    this.scene.add(this.trailMesh);
    for (let i = 0; i < TRAIL_CAPACITY; i++) {
      this.trails.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        life: 0.6,
        scale: 0,
        color: new THREE.Color('#ffffff'),
      });
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.trailMesh.setMatrixAt(i, _dummy.matrix);
      this.trailMesh.setColorAt(i, _color.set('#ffffff'));
    }

    // Pooled burst particles (boost gates, barrel rolls, Mach 1, finish fireworks)
    const partGeo = new THREE.OctahedronGeometry(0.58, 0);
    const partMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.particleMesh = new THREE.InstancedMesh(partGeo, partMat, PARTICLE_CAPACITY);
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);
    for (let i = 0; i < PARTICLE_CAPACITY; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        life: 0.5,
        scale: 0,
        color: new THREE.Color('#fbbf24'),
      });
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _color.set('#fbbf24'));
    }

    // Pooled high-speed camera wind streaks
    const streakGeo = new THREE.BoxGeometry(0.11, 0.11, 1);
    const streakMat = new THREE.MeshBasicMaterial({
      color: '#fff8e7',
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.streakMesh = new THREE.InstancedMesh(streakGeo, streakMat, STREAK_CAPACITY);
    this.streakMesh.frustumCulled = false;
    this.scene.add(this.streakMesh);
    for (let i = 0; i < STREAK_CAPACITY; i++) {
      this.streaks.push({
        x: (Math.random() - 0.5) * 95,
        y: (Math.random() - 0.5) * 60,
        z: -Math.random() * 140,
        speed: 140 + Math.random() * 120,
        len: 8 + Math.random() * 18,
      });
    }

    // Pooled biome-reactive atmosphere weather motes (delicate glowing pollen, dust, embers, mist)
    const wGeo = new THREE.SphereGeometry(0.16, 6, 4);
    const wMat = new THREE.MeshBasicMaterial({
      color: '#fef3c7',
      transparent: true,
      opacity: 0.46,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.weatherMesh = new THREE.InstancedMesh(wGeo, wMat, WEATHER_CAPACITY);
    this.weatherMesh.frustumCulled = false;
    this.scene.add(this.weatherMesh);
    for (let i = 0; i < WEATHER_CAPACITY; i++) {
      this.weatherMotes.push({
        x: (Math.random() - 0.5) * 140,
        y: (Math.random() - 0.5) * 80,
        z: (Math.random() - 0.5) * 160,
        drift: 0.7 + Math.random() * 1.4,
        scale: 0.55 + Math.random() * 0.9,
      });
    }

    // Pooled expanding 3D sonic shockwave rings (boost gates, Mach 1, barrel rolls!)
    const swGeo = new THREE.TorusGeometry(4.5, 0.35, 8, 36);
    for (let i = 0; i < SHOCKWAVE_CAPACITY; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(swGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shockwaves.push({ mesh, mat, active: false, age: 0, life: 0.55, maxScale: 7 });
    }

    // Slipstream draft cone indicator ring around player jet nose when locked in draft
    this.draftRingMesh = new THREE.Mesh(
      new THREE.TorusGeometry(6.8, 0.25, 8, 28),
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.scene.add(this.draftRingMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();

    if (autostart) {
      this.startRace();
    } else {
      document.body.dataset.state = 'title';
      this.snapCameraImmediate();
      this.pushHudSnapshot(true);
    }

    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();
  }

  private getResponsiveBaseFov(aspect: number): number {
    if (aspect < 0.75) return 78;
    if (aspect < 1.05) return 72;
    return 64;
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.audio.unlock();
    const code = e.code;

    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    const wasHeld = this.keys.has(code);
    this.keys.add(code);

    if (wasHeld) return;

    if (this.sim.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startRace(true);
      } else if (code === 'KeyM') {
        this.toggleMute();
      }
      return;
    }

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (code === 'KeyC') {
      this.cycleCamera();
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.sim.phase === 'playing') {
        this.pauseRace();
      } else if (this.sim.phase === 'paused') {
        this.resumeRace();
      }
      return;
    }

    if (code === 'KeyR' && (this.sim.phase === 'playing' || this.sim.phase === 'paused' || this.sim.phase === 'gameover')) {
      this.startRace(true);
      return;
    }

    if (this.sim.phase === 'playing') {
      if (code === 'KeyQ') this.pendingRollLeft = true;
      if (code === 'KeyE') this.pendingRollRight = true;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.touchBoost = false;
    this.touchBrake = false;
    this.touchSteerX = 0;
    this.touchSteerY = 0;
    this.pendingRollLeft = false;
    this.pendingRollRight = false;
  };

  private handleVisibility = (): void => {
    if (document.hidden) this.handleBlur();
  };

  private nextUniqueTrackSeed(): number {
    let seed = generateTrackSeed();
    let tries = 0;
    while (seed === this.track.seed && tries < 6) {
      seed = generateTrackSeed();
      tries++;
    }
    return seed;
  }

  private loadTrack(seed: number): void {
    if (this.track.seed === seed) return;
    this.scene.remove(this.world.group);
    this.world.dispose();
    this.track = createCircuitTrack(seed);
    this.sim.track = this.track;
    this.world = buildRaceWorld(this.textures, this.isSoftwareGl, this.track);
    this.scene.add(this.world.group);
    this.sunKeyLight.position.copy(this.world.sunDir).multiplyScalar(650);
  }

  public startRace(fromUserGesture = false): void {
    if (fromUserGesture) this.audio.unlock();
    this.keys.clear();
    this.pendingRollLeft = false;
    this.pendingRollRight = false;
    this.bannerText = null;
    this.bannerTimer = 0;
    this.callout = null;
    this.calloutTimer = 0;
    this.yellowRingCount = 0;
    this.blueRingCount = 0;
    this.loadTrack(this.nextUniqueTrackSeed());
    this.lastTimeMs = performance.now();
    resetRace(this.sim, 'playing', this.sim.playerLivery);
    for (const rig of this.jets.values()) rig.root.visible = true;
    this.syncJetLiveries();
    this.showBanner(this.track.name, 'cyan', 2.0);
    document.body.dataset.state = 'playing';
    this.callbacks.onPhaseChange('playing');
    this.snapCameraImmediate();
    this.pushHudSnapshot(true);
  }

  public pauseRace(): void {
    if (this.sim.phase !== 'playing') return;
    this.sim.phase = 'paused';
    this.keys.clear();
    this.audio.updateEngine(false, 0, 0, false);
    document.body.dataset.state = 'paused';
    this.callbacks.onPhaseChange('paused');
    this.pushHudSnapshot(true);
  }

  public resumeRace(): void {
    if (this.sim.phase !== 'paused') return;
    this.sim.phase = 'playing';
    this.lastTimeMs = performance.now();
    document.body.dataset.state = 'playing';
    this.callbacks.onPhaseChange('playing');
    this.pushHudSnapshot(true);
  }

  public returnToTitle(): void {
    this.keys.clear();
    this.bannerText = null;
    this.callout = null;
    this.calloutTimer = 0;
    this.yellowRingCount = 0;
    this.blueRingCount = 0;
    this.stopMultiplayer();
    this.loadTrack(this.nextUniqueTrackSeed());
    resetRace(this.sim, 'title', this.sim.playerLivery);
    for (const rig of this.jets.values()) rig.root.visible = true;
    this.syncJetLiveries();
    this.audio.updateEngine(false, 0, 0, false);
    document.body.dataset.state = 'title';
    this.callbacks.onPhaseChange('title');
    this.snapCameraImmediate();
    this.pushHudSnapshot(true);
  }

  public startMultiplayerRace(
    room: MpRoomState,
    yourSlot: number,
    handlers: {
      onLocalState: (state: Omit<MpPeerTelemetry, 'id' | 'slot'>) => void;
      onLocalFinish: () => void;
    }
  ): void {
    this.audio.unlock();
    this.mpActive = true;
    this.mpYourSlot = yourSlot;
    this.mpStateSendAccum = 0;
    this.remotePeers.clear();
    this.mpOnLocalState = handlers.onLocalState;
    this.mpOnLocalFinish = handlers.onLocalFinish;

    this.keys.clear();
    this.pendingRollLeft = false;
    this.pendingRollRight = false;
    this.bannerText = null;
    this.bannerTimer = 0;
    this.callout = null;
    this.calloutTimer = 0;
    this.yellowRingCount = 0;
    this.blueRingCount = 0;
    this.lastTimeMs = performance.now();

    const myPlayer = room.players.find((p) => p.slot === yourSlot);
    if (typeof room.trackSeed === 'number' && room.trackSeed > 0) {
      this.loadTrack(room.trackSeed);
    }
    resetRace(this.sim, 'playing', myPlayer?.liveryId ?? this.sim.playerLivery);

    // Human-only multiplayer: keep ONLY friends who actually joined this room (zero AI bots!)
    const activeRacers = [] as typeof this.sim.racers;
    const allSlots = this.sim.racers;
    const activeIds = new Set<string>();
    const sortedPlayers = [...room.players].sort((a, b) => a.slot - b.slot);

    sortedPlayers.forEach((mp, idx) => {
      const template = allSlots[mp.slot] ?? allSlots[idx];
      if (!template) return;
      const preset = getLiveryPreset(mp.liveryId);
      template.mpSlot = mp.slot;
      template.isPlayer = mp.slot === yourSlot;
      template.isRemoteHuman = mp.slot !== yourSlot;
      template.name = mp.name;
      template.liveryId = mp.liveryId;
      template.accentHex = preset.accentHex;
      template.tailNumber = preset.tailNumber;
      template.position = idx + 1;
      activeRacers.push(template);
      activeIds.add(template.id);
    });

    this.sim.racers = activeRacers;
    for (const [id, rig] of this.jets.entries()) {
      rig.root.visible = activeIds.has(id);
    }

    this.sim.prevPlayerPosition = getPlayerRacer(this.sim).position;
    this.syncJetLiveries();
    this.showBanner(this.track.name, 'cyan', 2.0);
    document.body.dataset.state = 'playing';
    this.callbacks.onPhaseChange('playing');
    this.snapCameraImmediate();
    this.pushHudSnapshot(true);
  }

  public applyRemotePeerState(peer: MpPeerTelemetry): void {
    if (!this.mpActive || peer.slot === this.mpYourSlot) return;
    this.remotePeers.set(peer.slot, peer);
  }

  public applyMultiplayerRoomResults(room: MpRoomState): void {
    if (!this.mpActive) return;
    for (const p of room.players) {
      const r = this.sim.racers.find((x) => x.mpSlot === p.slot);
      if (!r) continue;
      if (p.finished && p.finishTime !== null) {
        r.finished = true;
        r.finishTime = p.finishTime;
      }
    }
    if (this.sim.finishSnapshot) {
      this.sim.finishSnapshot.standings = buildStandings(this.sim);
      const mine = this.sim.finishSnapshot.standings.find((s) => s.isPlayer);
      if (mine) {
        this.sim.finishSnapshot.position = mine.position;
        if (mine.finished && mine.finishTime > 0) this.sim.finishSnapshot.finishTime = mine.finishTime;
      }
      this.callbacks.onFinish(this.sim.finishSnapshot);
    }
    this.pushHudSnapshot(true);
  }

  public stopMultiplayer(): void {
    this.mpActive = false;
    this.remotePeers.clear();
    this.mpOnLocalState = null;
    this.mpOnLocalFinish = null;
  }

  public selectLivery(liveryId: LiveryId): void {
    setPlayerLivery(this.sim, liveryId);
    this.syncJetLiveries();
    try {
      localStorage.setItem(LIVERY_STORAGE_KEY, liveryId);
    } catch {
      // ignore
    }
    this.pushHudSnapshot(true);
  }

  private syncJetLiveries(): void {
    for (const r of this.sim.racers) {
      this.jets.get(r.id)?.setLivery(r.liveryId);
    }
  }

  public cycleCamera(): void {
    const order: CameraMode[] = ['TAIL', 'WIDE', 'COCKPIT'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    this.callbacks.onCameraChange?.(this.cameraMode);
    this.pushHudSnapshot(true);
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.pushHudSnapshot(true);
  }

  // Multi-touch external input setters (independent per control so 3+ simultaneous presses work)
  public setTouchSteer(x: number, y: number): void {
    this.touchSteerX = Math.max(-1, Math.min(1, x));
    this.touchSteerY = Math.max(-1, Math.min(1, y));
  }

  public setTouchBoost(active: boolean): void {
    this.audio.unlock();
    this.touchBoost = active;
  }

  public setTouchBrake(active: boolean): void {
    this.touchBrake = active;
  }

  public triggerRoll(dir: -1 | 1): void {
    this.audio.unlock();
    if (dir < 0) this.pendingRollLeft = true;
    else this.pendingRollRight = true;
  }

  private readInput(): RaceInput {
    let steerX = this.touchSteerX;
    let steerY = this.touchSteerY;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) steerX -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) steerX += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) steerY += 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) steerY -= 1;

    const rollLeft = this.pendingRollLeft;
    const rollRight = this.pendingRollRight;
    this.pendingRollLeft = false;
    this.pendingRollRight = false;

    return {
      steerX: Math.max(-1, Math.min(1, steerX)),
      steerY: Math.max(-1, Math.min(1, steerY)),
      boost: this.touchBoost || this.keys.has('Space'),
      brake: this.touchBrake || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      rollLeft,
      rollRight,
    };
  }

  private spawnTrail(pos: THREE.Vector3, colorHex: string, scale: number, life: number): void {
    const p = this.trails[this.trailCursor];
    this.trailCursor = (this.trailCursor + 1) % TRAIL_CAPACITY;
    p.active = true;
    p.pos.copy(pos);
    p.vel.set((Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.4);
    p.age = 0;
    p.life = life;
    p.scale = scale;
    p.color.set(colorHex);
  }

  private spawnBurst(origin: THREE.Vector3, colorHex: string, count: number, speed: number, scale = 1.0): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_CAPACITY;
      p.active = true;
      p.pos.copy(origin);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const sp = speed * (0.45 + Math.random() * 0.8);
      p.vel.set(
        Math.sin(phi) * Math.cos(theta) * sp,
        Math.cos(phi) * sp * 0.9,
        Math.sin(phi) * Math.sin(theta) * sp
      );
      p.age = 0;
      p.life = 0.4 + Math.random() * 0.48;
      p.scale = scale * (0.7 + Math.random() * 0.8);
      p.color.set(colorHex);
    }
  }

  private showBanner(text: string, tone: 'gold' | 'cyan' | 'emerald' | 'red', duration = 1.45): void {
    this.bannerText = text;
    this.bannerTone = tone;
    this.bannerTimer = duration;
    this.bannerSeq += 1;
  }

  private triggerRingCallout(kind: 'yellow' | 'blue'): void {
    if (kind === 'yellow') {
      this.yellowRingCount += 1;
      if (this.yellowRingCount % 3 !== 0) return;
      this.calloutSeq += 1;
      const lines = ['Good!', 'Good! Smooth flying!', 'Good! Kya line hai!'];
      const line = lines[this.samayLineIdx % lines.length];
      this.samayLineIdx += 1;
      this.callout = {
        id: this.calloutSeq,
        speaker: 'SAMAY RAINA',
        line,
        ringColor: 'gold',
        photoSrc: samayBadge,
      };
      this.calloutTimer = 2.45;
      this.audio.speakLine(line, 'samay');
    } else {
      this.blueRingCount += 1;
      if (this.blueRingCount % 3 !== 0) return;
      this.calloutSeq += 1;
      const lines = ['Shabash Mahashay!', 'Shabash Mahashay! Kya raftar hai!'];
      const line = lines[this.amitabhLineIdx % lines.length];
      this.amitabhLineIdx += 1;
      this.callout = {
        id: this.calloutSeq,
        speaker: 'AMITABH BACHCHAN',
        line,
        ringColor: 'cyan',
        photoSrc: amitabhBadge,
      };
      this.calloutTimer = 2.75;
      this.audio.speakLine(line, 'amitabh');
    }
  }

  private spawnShockwave(pos: THREE.Vector3, forward: THREE.Vector3, colorHex: string, maxScale = 7.5): void {
    const sw = this.shockwaves[this.shockCursor];
    this.shockCursor = (this.shockCursor + 1) % SHOCKWAVE_CAPACITY;
    sw.active = true;
    sw.age = 0;
    sw.life = 0.52;
    sw.maxScale = maxScale;
    sw.mat.color.set(colorHex);
    sw.mat.opacity = 0.92;
    sw.mesh.position.copy(pos);
    _v2.copy(pos).addScaledVector(forward, 12);
    sw.mesh.lookAt(_v2);
    sw.mesh.scale.setScalar(0.8);
    sw.mesh.visible = true;
  }

  private handleSimEvents(events: ReturnType<typeof stepRaceSim>): void {
    const player = getPlayerRacer(this.sim);
    const playerPos = _v1.set(player.worldPos.x, player.worldPos.y, player.worldPos.z);
    const playerFwd = _vForward.set(player.worldForward.x, player.worldForward.y, player.worldForward.z).normalize();

    for (const ev of events) {
      switch (ev.type) {
        case 'countdown_tick':
          this.audio.playCountdown(ev.value ?? 1);
          this.trauma = Math.min(1, this.trauma + 0.14);
          break;
        case 'race_go':
          this.audio.playCountdown(0);
          this.showBanner('GO!', 'emerald', 1.1);
          this.trauma = Math.min(1, this.trauma + 0.42);
          this.spawnBurst(playerPos, '#fbbf24', 22, 26, 1.3);
          this.spawnShockwave(playerPos, playerFwd, '#fbbf24', 8.5);
          break;
        case 'boost_gate':
          this.audio.playBoostGate(ev.value ?? 1);
          this.showBanner(`BOOST GATE ×${ev.value ?? 1}`, 'cyan', 1.2);
          this.triggerRingCallout('blue');
          this.trauma = Math.min(1, this.trauma + 0.34);
          this.globalBoostFlash = 1.0;
          this.world.triggerGatePulse(player.lastGatePassedId);
          this.spawnBurst(playerPos, '#38bdf8', 24, 34, 1.4);
          this.spawnShockwave(playerPos, playerFwd, '#38bdf8', 9.0);
          break;
        case 'checkpoint_gate':
          this.audio.playCheckpoint(ev.value ?? 1);
          this.triggerRingCallout('yellow');
          this.world.triggerGatePulse(player.lastGatePassedId);
          this.spawnBurst(playerPos, '#fbbf24', 10, 20, 1.0);
          this.spawnShockwave(playerPos, playerFwd, '#fbbf24', 6.5);
          break;
        case 'barrel_roll':
          this.audio.playBarrelRoll();
          this.showBanner('BARREL ROLL', 'gold', 1.1);
          this.trauma = Math.min(1, this.trauma + 0.24);
          this.spawnBurst(playerPos, '#fef3c7', 16, 22, 1.1);
          this.spawnShockwave(playerPos, playerFwd, '#fef3c7', 5.8);
          break;
        case 'sonic_boom':
          this.audio.playSonicBoom();
          this.showBanner('MACH 1.0!', 'cyan', 1.3);
          this.trauma = Math.min(1, this.trauma + 0.48);
          this.sim.hitstopTimer = 0.032;
          this.spawnBurst(playerPos, '#e0f2fe', 26, 42, 1.5);
          this.spawnShockwave(playerPos, playerFwd, '#e0f2fe', 11.5);
          break;
        case 'overtake':
          this.audio.playOvertake();
          this.showBanner(ev.label ?? 'OVERTAKE!', 'emerald', 1.3);
          this.trauma = Math.min(1, this.trauma + 0.18);
          break;
        case 'slipstream_lock':
          this.showBanner('SLIPSTREAM', 'cyan', 1.05);
          break;
        case 'lap_complete':
          this.audio.playLap(false);
          this.showBanner(ev.label ?? 'LAP 2', 'gold', 1.65);
          this.spawnBurst(playerPos, '#fbbf24', 20, 30, 1.3);
          break;
        case 'final_lap':
          this.audio.playLap(true);
          this.showBanner('FINAL LAP', 'red', 1.8);
          this.trauma = Math.min(1, this.trauma + 0.3);
          this.spawnBurst(playerPos, '#f43f5e', 28, 36, 1.45);
          break;
        case 'jet_bump':
          this.audio.playBump();
          this.trauma = Math.min(1, this.trauma + 0.26);
          break;
        case 'race_finish': {
          this.audio.playFinish(player.position);
          this.spawnBurst(playerPos, '#fbbf24', 36, 48, 1.8);
          this.spawnBurst(playerPos, '#38bdf8', 24, 38, 1.6);
          if (this.mpActive) {
            this.mpOnLocalFinish?.();
          }
          const snap = this.sim.finishSnapshot;
          if (snap) {
            if (this.bestRaceTime === null || snap.finishTime < this.bestRaceTime) {
              this.bestRaceTime = snap.finishTime;
              snap.isNewRecord = true;
              try {
                localStorage.setItem(BEST_TIME_STORAGE_KEY, String(snap.finishTime));
              } catch {
                // ignore
              }
            }
            document.body.dataset.state = 'gameover';
            this.callbacks.onPhaseChange('gameover');
            this.callbacks.onFinish({ ...snap });
            this.pushHudSnapshot(true);
          }
          break;
        }
      }
    }
  }

  private syncJetMeshes(dt: number): void {
    this.trailSpawnAccum += dt;
    const emitTrail = this.trailSpawnAccum >= (this.isSoftwareGl ? 0.04 : 0.022);
    if (emitTrail) this.trailSpawnAccum = 0;

    for (const r of this.sim.racers) {
      const rig = this.jets.get(r.id);
      if (!rig) continue;

      rig.root.position.set(r.worldPos.x, r.worldPos.y, r.worldPos.z);

      // Basis matrix where local -Z points forward along spline tangent
      _vForward.set(r.worldForward.x, r.worldForward.y, r.worldForward.z).normalize();
      _vRight.set(r.worldRight.x, r.worldRight.y, r.worldRight.z).normalize();
      _vUp.crossVectors(_vRight, _vForward).normalize();
      _m4.makeBasis(_vRight, _vUp, _vForward.clone().negate());
      _q1.setFromRotationMatrix(_m4);

      _qBank.setFromAxisAngle(_axisZ, r.bankAngle);
      _qPitch.setFromAxisAngle(_axisX, r.pitchAngle);
      _qBarrel.setFromAxisAngle(_axisZ, -r.barrelRollAngle);

      rig.root.quaternion.copy(_q1).multiply(_qBank).multiply(_qPitch).multiply(_qBarrel);

      rig.updateAnimation({
        time: this.elapsedClock,
        rollInput: r.rollInputSmooth,
        pitchInput: r.pitchInputSmooth,
        yawInput: r.yawInputSmooth,
        afterburner: r.afterburner,
        vaporCone: r.vaporCone,
        hitFlash: r.hitFlash,
        isDrafting: r.isDrafting,
      });

      if (emitTrail && this.sim.phase !== 'paused') {
        const preset = getLiveryPreset(r.liveryId);
        const speedNorm = Math.max(0, Math.min(1, r.speed / 240));
        if (speedNorm > 0.25) {
          rig.leftWingtipAnchor.getWorldPosition(_v1);
          rig.rightWingtipAnchor.getWorldPosition(_v2);
          const col = r.boostActive || r.boostBurstTimer > 0 ? preset.trailHex : '#e2e8f0';
          const life = r.boostActive ? 0.65 : 0.44;
          const sc = (r.boostActive ? 0.95 : 0.65) * (0.6 + speedNorm * 0.4);
          this.spawnTrail(_v1, col, sc, life);
          this.spawnTrail(_v2, col, sc, life);
        }
      }
    }

    // Update slipstream draft ring around player jet
    const player = getPlayerRacer(this.sim);
    const dm = this.draftRingMesh.material as THREE.MeshBasicMaterial;
    if (player.isDrafting && this.sim.phase === 'playing') {
      dm.opacity = 0.28 + Math.sin(this.elapsedClock * 20) * 0.12;
      this.draftRingMesh.visible = true;
      this.draftRingMesh.position.set(
        player.worldPos.x + player.worldForward.x * 11,
        player.worldPos.y + player.worldForward.y * 11,
        player.worldPos.z + player.worldForward.z * 11
      );
      _v1.set(
        this.draftRingMesh.position.x + player.worldForward.x * 10,
        this.draftRingMesh.position.y + player.worldForward.y * 10,
        this.draftRingMesh.position.z + player.worldForward.z * 10
      );
      this.draftRingMesh.lookAt(_v1);
      const pulse = 0.92 + Math.sin(this.elapsedClock * 22) * 0.14;
      this.draftRingMesh.scale.setScalar(pulse);
    } else {
      this.draftRingMesh.visible = false;
    }
  }

  private updateVfxPools(dt: number): void {
    // Wingtip contrails
    for (let i = 0; i < TRAIL_CAPACITY; i++) {
      const p = this.trails[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.trailMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const k = 1 - p.age / p.life;
      p.pos.addScaledVector(p.vel, dt);
      _dummy.position.copy(p.pos);
      _dummy.scale.setScalar(p.scale * (0.45 + (1 - k) * 1.45) * k);
      _dummy.updateMatrix();
      this.trailMesh.setMatrixAt(i, _dummy.matrix);
      this.trailMesh.setColorAt(i, p.color);
    }
    this.trailMesh.instanceMatrix.needsUpdate = true;
    if (this.trailMesh.instanceColor) this.trailMesh.instanceColor.needsUpdate = true;

    // Burst sparks
    for (let i = 0; i < PARTICLE_CAPACITY; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const k = 1 - p.age / p.life;
      p.pos.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(0.96);
      _dummy.position.copy(p.pos);
      _dummy.rotation.set(p.age * 7, p.age * 5, 0);
      _dummy.scale.setScalar(p.scale * k * 1.4);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;

    // Camera-attached speed lines surging during high speed / boost
    const player = getPlayerRacer(this.sim);
    const showStreaks =
      this.sim.phase === 'playing' && this.sim.countdownTimer <= 0 && (player.speed > 185 || player.boostActive);
    this.streakMesh.visible = showStreaks;
    if (showStreaks) {
      const boostMult = player.boostActive || player.boostBurstTimer > 0 ? 1.85 : 1.0;
      const mat = this.streakMesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.min(0.68, ((player.speed - 175) / 140) * 0.55 + (player.boostActive ? 0.25 : 0));

      for (let i = 0; i < STREAK_CAPACITY; i++) {
        const s = this.streaks[i];
        s.z += s.speed * boostMult * dt;
        if (s.z > 8) {
          s.x = (Math.random() - 0.5) * 90;
          s.y = (Math.random() - 0.5) * 56;
          if (Math.hypot(s.x, s.y) < 12) s.x += s.x >= 0 ? 14 : -14;
          s.z = -125 - Math.random() * 45;
        }
        _v1.set(s.x, s.y, s.z).applyQuaternion(this.camera.quaternion).add(this.camera.position);
        _dummy.position.copy(_v1);
        _dummy.quaternion.copy(this.camera.quaternion);
        _dummy.scale.set(1, 1, s.len * boostMult);
        _dummy.updateMatrix();
        this.streakMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.streakMesh.instanceMatrix.needsUpdate = true;
    }

    // Update expanding 3D sonic shockwave rings
    for (let i = 0; i < SHOCKWAVE_CAPACITY; i++) {
      const sw = this.shockwaves[i];
      if (!sw.active) continue;
      sw.age += dt;
      if (sw.age >= sw.life) {
        sw.active = false;
        sw.mesh.visible = false;
        continue;
      }
      const p = sw.age / sw.life;
      const eased = 1 - Math.pow(1 - p, 3);
      sw.mesh.scale.setScalar(0.8 + eased * sw.maxScale);
      sw.mat.opacity = (1 - p) * 0.88;
    }

    // Update biome-reactive ambient weather motes floating around the camera!
    const wMat = this.weatherMesh.material as THREE.MeshBasicMaterial;
    wMat.color.copy(this.world.particleColor);
    const rise = this.world.particleRise;
    for (let i = 0; i < WEATHER_CAPACITY; i++) {
      const m = this.weatherMotes[i];
      m.y += rise * m.drift * dt;
      m.x += Math.sin(this.elapsedClock * 0.8 + i) * 3.5 * dt;
      if (m.y > 42) m.y = -40;
      if (m.y < -42) m.y = 40;
      _v1.set(m.x, m.y, m.z).add(this.camera.position);
      _dummy.position.copy(_v1);
      _dummy.rotation.set(this.elapsedClock + i, this.elapsedClock * 0.7, 0);
      _dummy.scale.setScalar(m.scale);
      _dummy.updateMatrix();
      this.weatherMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.weatherMesh.instanceMatrix.needsUpdate = true;
  }

  private snapCameraImmediate(): void {
    const player = getPlayerRacer(this.sim);
    if (this.sim.phase === 'title') {
      this.camPos.set(
        player.worldPos.x - player.worldForward.x * 24 + player.worldRight.x * 13 + player.worldUp.x * 7.5,
        player.worldPos.y - player.worldForward.y * 24 + player.worldRight.y * 13 + player.worldUp.y * 7.5,
        player.worldPos.z - player.worldForward.z * 24 + player.worldRight.z * 13 + player.worldUp.z * 7.5
      );
      this.camLook.set(
        player.worldPos.x + player.worldForward.x * 46 - player.worldRight.x * 4,
        player.worldPos.y + player.worldForward.y * 46 + 2.5,
        player.worldPos.z + player.worldForward.z * 46 - player.worldRight.z * 4
      );
    } else {
      this.camPos.set(
        player.worldPos.x - player.worldForward.x * 20.5 + player.worldUp.x * 6.8,
        player.worldPos.y - player.worldForward.y * 20.5 + player.worldUp.y * 6.8,
        player.worldPos.z - player.worldForward.z * 20.5 + player.worldUp.z * 6.8
      );
      this.camLook.set(
        player.worldPos.x + player.worldForward.x * 72,
        player.worldPos.y + player.worldForward.y * 72 + 1.5,
        player.worldPos.z + player.worldForward.z * 72
      );
    }
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private updateCamera(dt: number): void {
    const player = getPlayerRacer(this.sim);
    const f = _vForward.set(player.worldForward.x, player.worldForward.y, player.worldForward.z).normalize();
    const r = _vRight.set(player.worldRight.x, player.worldRight.y, player.worldRight.z).normalize();
    const u = _vUp.set(player.worldUp.x, player.worldUp.y, player.worldUp.z).normalize();

    let desiredBank = 0;
    let baseFov = this.getResponsiveBaseFov(this.camera.aspect);

    if (this.sim.phase === 'title') {
      // Sweeping heroic 3/4 formation flyby keeping calm sky upper-left for title lockup
      const orbit = Math.sin(this.elapsedClock * 0.28) * 10;
      _v1.set(
        player.worldPos.x - f.x * 25 + r.x * (13 + orbit * 0.45) + u.x * 7.8,
        player.worldPos.y - f.y * 25 + r.y * (13 + orbit * 0.45) + u.y * 7.8,
        player.worldPos.z - f.z * 25 + r.z * (13 + orbit * 0.45) + u.z * 7.8
      );
      _v2.set(
        player.worldPos.x + f.x * 48 - r.x * 4,
        player.worldPos.y + f.y * 48 + u.y * 2.5,
        player.worldPos.z + f.z * 48 - r.z * 4
      );
      baseFov = 58;
      this.camPos.lerp(_v1, 1 - Math.exp(-3.8 * dt));
      this.camLook.lerp(_v2, 1 - Math.exp(-5.0 * dt));
    } else if (this.sim.phase === 'gameover') {
      // Victory orbiting chase camera admiring the victorious jet over the bay
      const ang = this.elapsedClock * 0.55;
      _v1.set(
        player.worldPos.x + Math.cos(ang) * 32,
        player.worldPos.y + 11,
        player.worldPos.z + Math.sin(ang) * 32
      );
      _v2.set(player.worldPos.x, player.worldPos.y + 1, player.worldPos.z);
      baseFov = 56;
      this.camPos.lerp(_v1, 1 - Math.exp(-3.0 * dt));
      this.camLook.lerp(_v2, 1 - Math.exp(-5.0 * dt));
    } else {
      // Active racing cameras
      const boostDist = player.boostActive || player.boostBurstTimer > 0 ? 3.5 : 0;
      const swayX = -player.velX * 0.12;
      const swayY = -player.velY * 0.08;

      if (this.cameraMode === 'TAIL') {
        _v1.set(
          player.worldPos.x - f.x * (20.5 + boostDist) + r.x * swayX + u.x * (6.8 + swayY),
          player.worldPos.y - f.y * (20.5 + boostDist) + r.y * swayX + u.y * (6.8 + swayY),
          player.worldPos.z - f.z * (20.5 + boostDist) + r.z * swayX + u.z * (6.8 + swayY)
        );
        _v2.set(
          player.worldPos.x + f.x * 72,
          player.worldPos.y + f.y * 72 + 1.5,
          player.worldPos.z + f.z * 72
        );
        desiredBank = player.bankAngle * 0.25;
      } else if (this.cameraMode === 'WIDE') {
        _v1.set(
          player.worldPos.x - f.x * (34 + boostDist) + r.x * (swayX * 1.4 + 4.5) + u.x * (12.5 + swayY),
          player.worldPos.y - f.y * (34 + boostDist) + r.y * (swayX * 1.4 + 4.5) + u.y * (12.5 + swayY),
          player.worldPos.z - f.z * (34 + boostDist) + r.z * (swayX * 1.4 + 4.5) + u.z * (12.5 + swayY)
        );
        _v2.set(
          player.worldPos.x + f.x * 78,
          player.worldPos.y + f.y * 78,
          player.worldPos.z + f.z * 78
        );
        desiredBank = player.bankAngle * 0.16;
      } else {
        // COCKPIT close over-the-canopy dive immersion
        _v1.set(
          player.worldPos.x + f.x * 1.4 + u.x * 1.95,
          player.worldPos.y + f.y * 1.4 + u.y * 1.95,
          player.worldPos.z + f.z * 1.4 + u.z * 1.95
        );
        _v2.set(
          player.worldPos.x + f.x * 95,
          player.worldPos.y + f.y * 95,
          player.worldPos.z + f.z * 95
        );
        desiredBank = player.bankAngle * 0.65;
        baseFov += 6;
      }

      const posLambda = this.cameraMode === 'COCKPIT' ? 24 : 9.5;
      const lookLambda = this.cameraMode === 'COCKPIT' ? 26 : 12.5;
      this.camPos.lerp(_v1, 1 - Math.exp(-posLambda * dt));
      this.camLook.lerp(_v2, 1 - Math.exp(-lookLambda * dt));

      // Dynamic speed & boost FOV warp
      const speedExtra = Math.max(0, (player.speed - 180) * 0.09) + (player.boostActive ? 10 : 0) + (player.boostBurstTimer > 0 ? 7 : 0);
      baseFov = Math.min(92, baseFov + speedExtra);
    }

    this.camBank = THREE.MathUtils.damp(this.camBank, desiredBank, 7.5, dt);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, baseFov, 6.0, dt);
    this.camera.updateProjectionMatrix();

    // Trauma-squared decaying shake
    this.trauma = Math.max(0, this.trauma - dt * 1.65);
    const shakeAmt = this.trauma * this.trauma * 1.8;
    const sx = (Math.random() - 0.5) * shakeAmt;
    const sy = (Math.random() - 0.5) * shakeAmt;

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.camLook);
    this.camera.rotateZ(this.camBank + sx * 0.018);
  }

  private buildProjectedRivalTags(): ProjectedRivalTag[] {
    if (this.sim.phase !== 'playing') return [];
    const player = getPlayerRacer(this.sim);
    const tags: ProjectedRivalTag[] = [];

    for (const r of this.sim.racers) {
      if (r.isPlayer) continue;
      _v3.set(r.worldPos.x, r.worldPos.y + 4.8, r.worldPos.z);
      _v3.project(this.camera);
      // Guard behind-camera projections strictly: v.z >= -1 && v.z <= 1
      const inFront = _v3.z >= -1 && _v3.z <= 1;
      const sx = (_v3.x * 0.5 + 0.5) * 100;
      const sy = (-_v3.y * 0.5 + 0.5) * 100;
      const visible = inFront && sx >= 4 && sx <= 96 && sy >= 6 && sy <= 90;
      const dist = Math.hypot(
        r.worldPos.x - player.worldPos.x,
        r.worldPos.y - player.worldPos.y,
        r.worldPos.z - player.worldPos.z
      );
      tags.push({
        id: r.id,
        name: r.name,
        position: r.position,
        distanceM: Math.round(dist),
        screenX: sx,
        screenY: sy,
        color: r.accentHex,
        visible: visible && dist < 420,
        isDraftTarget: player.draftTargetId === r.id,
      });
    }
    return tags;
  }

  private pushHudSnapshot(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 75) return; // <= ~13Hz React updates
    this.lastHudPush = now;

    const player = getPlayerRacer(this.sim);
    const minimapJets: MinimapJetPoint[] = this.sim.racers.map((r) => {
      const mp = this.track.worldToMinimap(r.worldPos);
      return {
        id: r.id,
        x: mp.x,
        y: mp.y,
        color: r.accentHex,
        isPlayer: r.isPlayer,
        heading: Math.atan2(r.worldForward.x, -r.worldForward.z),
        position: r.position,
      };
    });

    const activePalette = BIOME_PALETTES[this.currentBiomeId];
    const snap: HudSnapshot = {
      phase: this.sim.phase,
      countdownValue: Math.ceil(this.sim.countdownTimer),
      countdownActive: this.sim.phase === 'playing' && this.sim.countdownTimer > 0,
      position: player.position,
      totalRacers: this.sim.racers.length,
      lap: Math.min(TOTAL_LAPS, player.lap),
      totalLaps: TOTAL_LAPS,
      raceTime: this.sim.raceTime,
      sectorName: getSectorName(player.s, this.track),
      biomeId: this.currentBiomeId,
      biomeName: activePalette.name,
      biomeAccentHex: activePalette.accentHex,
      speedKmh: speedToKmh(player.speed),
      mach: speedToMach(player.speed),
      boostEnergy: player.boostEnergy,
      boostActive: player.boostActive || player.boostBurstTimer > 0,
      isDrafting: player.isDrafting,
      slipstreamCharge: player.slipstreamCharge,
      barrelRollReady: player.barrelRollCooldown <= 0,
      barrelRollCooldownRatio: Math.max(0, Math.min(1, player.barrelRollCooldown / BARREL_ROLL_COOLDOWN)),
      gatesHit: player.gatesHit,
      overtakes: player.overtakes,
      gateStreak: player.gateStreak,
      cameraMode: this.cameraMode,
      muted: this.audio.isMuted(),
      standings: buildStandings(this.sim),
      minimapJets,
      trackName: this.track.name,
      trackSeed: this.track.seed,
      minimapPoints: this.track.minimapPoints,
      startLinePoint: this.track.startLinePoint,
      rivalTags: this.buildProjectedRivalTags(),
      bannerText: this.bannerTimer > 0 ? this.bannerText : null,
      bannerTone: this.bannerTone,
      bannerSeq: this.bannerSeq,
      callout: this.calloutTimer > 0 ? this.callout : null,
      bestRaceTime: this.bestRaceTime,
      isNewRecord: this.sim.finishSnapshot?.isNewRecord ?? false,
      playerBestLap: player.bestLapTime,
      playerBarrelRolls: player.barrelRolls,
    };

    this.callbacks.onHudUpdate(snap);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 6);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 6);
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const nowMs = performance.now();
    const realDeltaSec = Math.max(0, (nowMs - this.lastTimeMs) / 1000);
    // Cap physics dt at 0.05s for smooth jet handling, while wallDt keeps real race timing accurate (guarded against long tab-backgrounding)
    const wallDt = Math.min(realDeltaSec, 1.0);
    const rawDt = Math.min(realDeltaSec, 0.05);
    this.lastTimeMs = nowMs;
    const dt = rawDt > 0 ? rawDt : 0.016;

    if (this.sim.phase !== 'paused') {
      this.elapsedClock += dt;
      this.globalBoostFlash = Math.max(0, this.globalBoostFlash - dt * 2.5);
      if (this.bannerTimer > 0) {
        this.bannerTimer = Math.max(0, this.bannerTimer - dt);
        if (this.bannerTimer === 0) this.bannerText = null;
      }
      if (this.calloutTimer > 0) {
        this.calloutTimer = Math.max(0, this.calloutTimer - dt);
        if (this.calloutTimer === 0) this.callout = null;
      }

      const input = this.readInput();
      const events = stepRaceSim(this.sim, dt, input, wallDt);
      if (events.length > 0) this.handleSimEvents(events);

      const player = getPlayerRacer(this.sim);

      // Live multiplayer remote friend jet sync & throttled local state broadcast (~16 Hz)
      if (this.mpActive && this.sim.phase === 'playing') {
        const lerpK = 1 - Math.exp(-12 * dt);
        for (const [slot, peer] of this.remotePeers.entries()) {
          const r = this.sim.racers.find((x) => x.mpSlot === slot);
          if (!r || r.isPlayer) continue;
          r.s = peer.s;
          r.lap = peer.lap;
          r.totalProgress = r.totalProgress + (peer.totalProgress - r.totalProgress) * lerpK;
          r.offsetX += (peer.offsetX - r.offsetX) * lerpK;
          r.offsetY += (peer.offsetY - r.offsetY) * lerpK;
          r.speed += (peer.speed - r.speed) * lerpK;
          r.bankAngle += (peer.bankAngle - r.bankAngle) * lerpK;
          r.pitchAngle += (peer.pitchAngle - r.pitchAngle) * lerpK;
          r.barrelRollAngle += (peer.barrelRollAngle - r.barrelRollAngle) * lerpK;
          r.afterburner = peer.afterburner;
          r.boostActive = peer.boostActive;
          if (peer.finished && peer.finishTime > 0) {
            r.finished = true;
            r.finishTime = peer.finishTime;
          }
          syncRacerWorldTransform(r, this.track);
        }

        this.mpStateSendAccum += dt;
        if (this.mpStateSendAccum >= 0.06 && this.sim.countdownTimer <= 0) {
          this.mpStateSendAccum = 0;
          this.mpOnLocalState?.({
            s: player.s,
            lap: player.lap,
            totalProgress: player.totalProgress,
            offsetX: player.offsetX,
            offsetY: player.offsetY,
            speed: player.speed,
            bankAngle: player.bankAngle,
            pitchAngle: player.pitchAngle,
            barrelRollAngle: player.barrelRollAngle,
            afterburner: player.afterburner,
            boostActive: player.boostActive || player.boostBurstTimer > 0,
            finished: player.finished,
            finishTime: player.finishTime,
          });
        }
      }

      // Dynamic altitude + track-driven Biome Morphing!
      const frameT = player.s / this.track.totalLength;
      const bw = computeBiomeState(frameT, player.worldPos.y);
      this.world.applyBiomeBlend(bw, dt);
      (this.scene.background as THREE.Color).copy(this.world.fogColor);
      (this.scene.fog as THREE.Fog).color.copy(this.world.fogColor);
      this.hemiLight.color.copy(this.world.hemiSkyColor);
      this.hemiLight.groundColor.copy(this.world.hemiGroundColor);
      this.sunKeyLight.color.copy(this.world.keyLightColor);
      this.rimLight.color.copy(this.world.rimLightColor);

      if (bw.dominant !== this.currentBiomeId) {
        this.currentBiomeId = bw.dominant;
        if (this.sim.phase === 'playing' && this.sim.countdownTimer <= 0) {
          const pal = BIOME_PALETTES[bw.dominant];
          this.showBanner(pal.name, pal.bannerTone, 1.4);
        }
      }

      this.audio.updateEngine(
        this.sim.phase === 'playing',
        player.speed / 210,
        player.afterburner,
        player.isDrafting
      );

      this.world.update(this.elapsedClock, dt, this.globalBoostFlash);
      this.syncJetMeshes(dt);
      this.updateVfxPools(dt);
      this.updateCamera(dt);
    }

    this.renderer.render(this.scene, this.camera);
    this.pushHudSnapshot(false);
    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);

    for (const rig of this.jets.values()) rig.dispose();
    this.jets.clear();
    this.world.dispose();
    this.textures.dispose();
    this.audio.dispose();

    this.trailMesh.geometry.dispose();
    (this.trailMesh.material as THREE.Material).dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.streakMesh.geometry.dispose();
    (this.streakMesh.material as THREE.Material).dispose();
    this.weatherMesh.geometry.dispose();
    (this.weatherMesh.material as THREE.Material).dispose();
    for (const sw of this.shockwaves) {
      sw.mesh.geometry.dispose();
      sw.mat.dispose();
    }
    this.draftRingMesh.geometry.dispose();
    (this.draftRingMesh.material as THREE.Material).dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
