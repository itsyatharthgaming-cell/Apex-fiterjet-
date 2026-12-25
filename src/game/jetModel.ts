import * as THREE from 'three';
import { createTailNumberTexture, type ProceduralTexturePack } from './textures';
import { getLiveryPreset, type LiveryId, type LiveryPreset } from './types';

export interface FighterJetRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  leftFlaperon: THREE.Group;
  rightFlaperon: THREE.Group;
  leftStabilator: THREE.Group;
  rightStabilator: THREE.Group;
  leftRudder: THREE.Group;
  rightRudder: THREE.Group;
  leftAfterburnerCore: THREE.Mesh;
  rightAfterburnerCore: THREE.Mesh;
  leftAfterburnerOuter: THREE.Mesh;
  rightAfterburnerOuter: THREE.Mesh;
  shockDiamonds: THREE.Mesh[];
  vaporCone: THREE.Mesh;
  leftNavLight: THREE.Mesh;
  rightNavLight: THREE.Mesh;
  hitGlowMat: THREE.MeshBasicMaterial;
  leftWingtipAnchor: THREE.Object3D;
  rightWingtipAnchor: THREE.Object3D;
  exhaustAnchor: THREE.Object3D;
  tailNumMeshes: THREE.Mesh[];
  setLivery: (liveryId: LiveryId) => void;
  updateAnimation: (params: {
    time: number;
    rollInput: number;
    pitchInput: number;
    yawInput: number;
    afterburner: number;
    vaporCone: number;
    hitFlash: number;
    isDrafting: boolean;
  }) => void;
  dispose: () => void;
}

export function createFighterJet(
  initialLiveryId: LiveryId,
  textures: ProceduralTexturePack,
  isSoftwareGl: boolean
): FighterJetRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  let tailTex: THREE.CanvasTexture | null = null;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  let preset: LiveryPreset = getLiveryPreset(initialLiveryId);

  // Materials (high-gloss clearcoat metallic fuselage so golden sunset & aurora gleam off the wings!)
  const hullMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: preset.bodyHex,
      metalness: 0.72,
      roughness: 0.34,
      clearcoat: 0.85,
      clearcoatRoughness: 0.16,
      bumpMap: textures.jetBump,
      bumpScale: 0.045,
      roughnessMap: textures.jetRoughness,
    })
  );

  const secondaryMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: preset.secondaryHex,
      metalness: 0.45,
      roughness: 0.68,
      bumpMap: textures.jetBump,
      bumpScale: 0.03,
    })
  );

  const accentMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: preset.accentHex,
      metalness: 0.35,
      roughness: 0.22,
      clearcoat: 0.9,
      clearcoatRoughness: 0.14,
      emissive: preset.accentHex,
      emissiveIntensity: 0.22,
    })
  );

  const stripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: preset.stripeHex,
      metalness: 0.25,
      roughness: 0.28,
      emissive: preset.stripeHex,
      emissiveIntensity: 0.15,
    })
  );

  const nozzleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1e242e',
      metalness: 0.92,
      roughness: 0.26,
    })
  );

  const canopyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: preset.canopyTintHex,
      metalness: 0.15,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: isSoftwareGl ? 0.72 : 0.78,
      ior: 1.55,
      envMapIntensity: 1.6,
    })
  );

  const flameCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: preset.afterburnerCoreHex,
      map: textures.flameGrad,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const flameOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: preset.afterburnerOuterHex,
      map: textures.flameGrad,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const shockMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#fffbeb',
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const hitGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#fff7ed',
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  // --- 1. Primary sculpted fuselage & chined forward body ---
  // Jet faces local -Z, tail exhaust at +Z
  const fuseShape = new THREE.Shape();
  fuseShape.moveTo(0, -1.65);
  fuseShape.lineTo(1.8, -0.35);
  fuseShape.lineTo(1.25, 0.72);
  fuseShape.lineTo(0, 0.92);
  fuseShape.lineTo(-1.25, 0.72);
  fuseShape.lineTo(-1.8, -0.35);
  fuseShape.closePath();

  const fuseGeo = trackGeo(
    new THREE.ExtrudeGeometry(fuseShape, {
      depth: 7.4,
      bevelEnabled: true,
      bevelThickness: 0.55,
      bevelSize: 0.25,
      bevelSegments: 2,
    })
  );
  fuseGeo.translate(0, 0.35, -3.5);
  const fuseMesh = new THREE.Mesh(fuseGeo, hullMat);
  fuseMesh.scale.set(1.02, 0.68, 1.0);
  fuseMesh.castShadow = !isSoftwareGl;
  fuseMesh.receiveShadow = !isSoftwareGl;
  bodyPivot.add(fuseMesh);

  // Raised dorsal spine
  const spineGeo = trackGeo(new THREE.BoxGeometry(1.15, 0.48, 6.2));
  const spine = new THREE.Mesh(spineGeo, secondaryMat);
  spine.position.set(0, 0.72, 0.85);
  bodyPivot.add(spine);

  // Sculpted stealth nose radome (pointing -Z)
  const radomePts = [
    new THREE.Vector2(0.01, 4.1),
    new THREE.Vector2(0.28, 3.1),
    new THREE.Vector2(0.65, 2.0),
    new THREE.Vector2(1.08, 0.8),
    new THREE.Vector2(1.32, 0),
  ];
  const radomeGeo = trackGeo(new THREE.LatheGeometry(radomePts, 16));
  radomeGeo.rotateX(-Math.PI / 2);
  const radome = new THREE.Mesh(radomeGeo, secondaryMat);
  radome.position.set(0, 0.16, -3.85);
  radome.scale.set(1.12, 0.68, 1.0);
  bodyPivot.add(radome);

  // Racing livery dorsal chevron stripe
  const dorsalStripeGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.08, 6.4));
  const dorsalStripe = new THREE.Mesh(dorsalStripeGeo, accentMat);
  dorsalStripe.position.set(0, 0.99, 0.75);
  bodyPivot.add(dorsalStripe);

  // --- 2. Tinted bubble canopy + frame bow + pilot helmet ---
  const canopyGeo = trackGeo(new THREE.SphereGeometry(0.86, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52));
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 0.52, -2.15);
  canopy.scale.set(0.9, 0.96, 2.55);
  bodyPivot.add(canopy);

  const canopyBowGeo = trackGeo(new THREE.TorusGeometry(0.76, 0.06, 8, 18, Math.PI));
  const canopyBow = new THREE.Mesh(canopyBowGeo, secondaryMat);
  canopyBow.position.set(0, 0.56, -2.25);
  canopyBow.scale.set(0.95, 1.0, 1.0);
  bodyPivot.add(canopyBow);

  // Pilot helmet silhouette inside glass
  const helmetGeo = trackGeo(new THREE.SphereGeometry(0.28, 12, 10));
  const helmet = new THREE.Mesh(helmetGeo, stripeMat);
  helmet.position.set(0, 0.88, -2.3);
  bodyPivot.add(helmet);

  // --- 3. Twin air intake scoops (diverterless supersonic inlets) ---
  const intakeGeo = trackGeo(new THREE.BoxGeometry(1.12, 0.78, 3.8));
  const intakeDarkGeo = trackGeo(new THREE.BoxGeometry(0.88, 0.58, 0.2));
  const intakeDarkMat = trackMat(new THREE.MeshBasicMaterial({ color: '#05080f' }));

  for (const side of [-1, 1]) {
    const intake = new THREE.Mesh(intakeGeo, secondaryMat);
    intake.position.set(side * 1.48, -0.02, -1.55);
    intake.rotation.y = side * -0.14;
    bodyPivot.add(intake);

    const cavity = new THREE.Mesh(intakeDarkGeo, intakeDarkMat);
    cavity.position.set(side * 1.56, -0.02, -3.4);
    bodyPivot.add(cavity);
  }

  // --- 4. Twin engine nacelles & vectored nozzles ---
  const nacelleGeo = trackGeo(new THREE.CylinderGeometry(0.68, 0.76, 4.9, 14));
  nacelleGeo.rotateX(Math.PI / 2);
  const nozzleGeo = trackGeo(new THREE.CylinderGeometry(0.56, 0.7, 1.05, 14, 1, true));
  nozzleGeo.rotateX(Math.PI / 2);
  const burnerRingGeo = trackGeo(new THREE.RingGeometry(0.2, 0.5, 16));

  for (const side of [-1, 1]) {
    const nac = new THREE.Mesh(nacelleGeo, hullMat);
    nac.position.set(side * 0.92, 0.14, 2.05);
    nac.castShadow = !isSoftwareGl;
    bodyPivot.add(nac);

    const noz = new THREE.Mesh(nozzleGeo, nozzleMat);
    noz.position.set(side * 0.92, 0.14, 4.88);
    bodyPivot.add(noz);

    const burnerGlow = new THREE.Mesh(burnerRingGeo, flameOuterMat);
    burnerGlow.position.set(side * 0.92, 0.14, 4.46);
    bodyPivot.add(burnerGlow);
  }

  // --- 5. Swept delta main wings + livery stripes + animated flaperons ---
  const buildWingShape = (side: number) => {
    const s = new THREE.Shape();
    s.moveTo(0, -2.5);
    s.lineTo(side * 5.65, 2.05);
    s.lineTo(side * 5.65, 2.95);
    s.lineTo(side * 2.1, 2.65);
    s.lineTo(0, 2.85);
    s.closePath();
    return s;
  };

  const wingExtrudeOpts = {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 2,
  };

  for (const side of [-1, 1]) {
    const wGeo = trackGeo(new THREE.ExtrudeGeometry(buildWingShape(side), wingExtrudeOpts));
    wGeo.rotateX(Math.PI / 2);
    const wing = new THREE.Mesh(wGeo, hullMat);
    wing.position.set(side * 1.12, 0.24, 0.35);
    wing.castShadow = !isSoftwareGl;
    wing.receiveShadow = !isSoftwareGl;
    bodyPivot.add(wing);

    // Flush diagonal racing stripe on wing
    const stGeo = trackGeo(new THREE.BoxGeometry(3.8, 0.07, 0.62));
    const st = new THREE.Mesh(stGeo, accentMat);
    st.position.set(side * 3.8, 0.34, 1.35);
    st.rotation.y = side * -0.58;
    bodyPivot.add(st);

    const st2Geo = trackGeo(new THREE.BoxGeometry(2.6, 0.07, 0.26));
    const st2 = new THREE.Mesh(st2Geo, stripeMat);
    st2.position.set(side * 3.3, 0.345, 2.05);
    st2.rotation.y = side * -0.58;
    bodyPivot.add(st2);

    // Sleek wingtip smoke/telemetry rail pod
    const podGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 1.9, 8));
    podGeo.rotateX(Math.PI / 2);
    const pod = new THREE.Mesh(podGeo, secondaryMat);
    pod.position.set(side * 6.72, 0.18, 2.85);
    bodyPivot.add(pod);
  }

  // Articulated Flaperon pivots
  const flapGeo = trackGeo(new THREE.BoxGeometry(2.55, 0.14, 0.72));
  const leftFlaperon = new THREE.Group();
  leftFlaperon.position.set(-3.75, 0.16, 3.05);
  const lfMesh = new THREE.Mesh(flapGeo, secondaryMat);
  lfMesh.position.set(0, 0, 0.34);
  leftFlaperon.add(lfMesh);
  bodyPivot.add(leftFlaperon);

  const rightFlaperon = new THREE.Group();
  rightFlaperon.position.set(3.75, 0.16, 3.05);
  const rfMesh = new THREE.Mesh(flapGeo, secondaryMat);
  rfMesh.position.set(0, 0, 0.34);
  rightFlaperon.add(rfMesh);
  bodyPivot.add(rightFlaperon);

  // --- 6. Animated all-moving horizontal stabilators ---
  const buildStab = (side: number) => {
    const s = new THREE.Shape();
    s.moveTo(0, -1.05);
    s.lineTo(side * 2.55, 0.65);
    s.lineTo(side * 2.35, 1.35);
    s.lineTo(0, 1.15);
    s.closePath();
    const g = trackGeo(
      new THREE.ExtrudeGeometry(s, {
        depth: 0.12,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.03,
        bevelSegments: 1,
      })
    );
    g.rotateX(Math.PI / 2);
    return g;
  };

  const leftStabilator = new THREE.Group();
  leftStabilator.position.set(-1.38, 0.18, 3.95);
  leftStabilator.add(new THREE.Mesh(buildStab(-1), hullMat));
  const lStabTip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.9, 0.18, 0.36)), accentMat);
  lStabTip.position.set(-2.0, 0.0, 0.9);
  leftStabilator.add(lStabTip);
  bodyPivot.add(leftStabilator);

  const rightStabilator = new THREE.Group();
  rightStabilator.position.set(1.38, 0.18, 3.95);
  rightStabilator.add(new THREE.Mesh(buildStab(1), hullMat));
  const rStabTip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.9, 0.18, 0.36)), accentMat);
  rStabTip.position.set(2.0, 0.0, 0.9);
  rightStabilator.add(rStabTip);
  bodyPivot.add(rightStabilator);

  // --- 7. Canted twin vertical tail fins + animated rudders + tail numbers ---
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(1.75, 2.55);
  finShape.lineTo(3.0, 2.55);
  finShape.lineTo(2.75, 0);
  finShape.closePath();
  const finGeo = trackGeo(
    new THREE.ExtrudeGeometry(finShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 1,
    })
  );
  finGeo.rotateY(-Math.PI / 2);

  const rudderGeo = trackGeo(new THREE.BoxGeometry(0.11, 2.1, 0.62));
  const leftRudder = new THREE.Group();
  const rightRudder = new THREE.Group();

  tailTex = createTailNumberTexture(preset.tailNumber, preset.accentHex);
  const tailDecalMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: tailTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  const tailDecalGeo = trackGeo(new THREE.PlaneGeometry(1.45, 1.45));
  const tailNumMeshes: THREE.Mesh[] = [];

  for (const side of [-1, 1]) {
    const finGroup = new THREE.Group();
    finGroup.position.set(side * 1.46, 0.54, 1.95);
    finGroup.rotation.z = side * -0.4; // Signature F-22/Su-57 outward cant!
    const finMesh = new THREE.Mesh(finGeo, hullMat);
    finMesh.castShadow = !isSoftwareGl;
    finGroup.add(finMesh);

    // Flush glowing tip flash on top of tail fin
    const tipFlash = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 0.24, 1.38)), accentMat);
    tipFlash.position.set(-0.07, 2.52, 2.38);
    finGroup.add(tipFlash);

    // Racing number decal (outside face)
    const decal = new THREE.Mesh(tailDecalGeo, tailDecalMat);
    decal.position.set(side > 0 ? 0.11 : -0.25, 1.35, 1.9);
    decal.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    finGroup.add(decal);
    tailNumMeshes.push(decal);

    // Animated rudder hinge
    const rPivot = side < 0 ? leftRudder : rightRudder;
    rPivot.position.set(-0.07, 1.25, 2.86);
    const rm = new THREE.Mesh(rudderGeo, secondaryMat);
    rm.position.set(0, 0, 0.3);
    rPivot.add(rm);
    finGroup.add(rPivot);

    bodyPivot.add(finGroup);
  }

  // --- 8. Dual-layered afterburner flames & Mach shock diamonds ---
  const coreGeo = trackGeo(new THREE.ConeGeometry(0.38, 2.75, 12, 1, true));
  coreGeo.rotateX(Math.PI / 2);
  coreGeo.translate(0, 0, 1.38);

  const outerGeo = trackGeo(new THREE.ConeGeometry(0.56, 3.85, 14, 1, true));
  outerGeo.rotateX(Math.PI / 2);
  outerGeo.translate(0, 0, 1.92);

  const leftAfterburnerCore = new THREE.Mesh(coreGeo, flameCoreMat);
  leftAfterburnerCore.position.set(-0.92, 0.14, 5.15);
  bodyPivot.add(leftAfterburnerCore);

  const rightAfterburnerCore = new THREE.Mesh(coreGeo, flameCoreMat);
  rightAfterburnerCore.position.set(0.92, 0.14, 5.15);
  bodyPivot.add(rightAfterburnerCore);

  const leftAfterburnerOuter = new THREE.Mesh(outerGeo, flameOuterMat);
  leftAfterburnerOuter.position.set(-0.92, 0.14, 5.05);
  bodyPivot.add(leftAfterburnerOuter);

  const rightAfterburnerOuter = new THREE.Mesh(outerGeo, flameOuterMat);
  rightAfterburnerOuter.position.set(0.92, 0.14, 5.05);
  bodyPivot.add(rightAfterburnerOuter);

  const shockDiamonds: THREE.Mesh[] = [];
  const diamondGeo = trackGeo(new THREE.OctahedronGeometry(0.28, 0));
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const dm = new THREE.Mesh(diamondGeo, shockMat);
      dm.position.set(side * 0.92, 0.14, 6.2 + k * 1.15);
      dm.scale.set(0.9 - k * 0.15, 0.9 - k * 0.15, 1.8);
      bodyPivot.add(dm);
      shockDiamonds.push(dm);
    }
  }

  // Twin blazing nozzle flare halos (cinematic lens-glow punch right behind exhaust!)
  const flareMat = trackMat(
    new THREE.SpriteMaterial({
      map: textures.softGlow,
      color: preset.afterburnerOuterHex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const leftFlare = new THREE.Sprite(flareMat);
  leftFlare.position.set(-0.92, 0.14, 5.45);
  leftFlare.scale.set(3.2, 3.2, 1);
  bodyPivot.add(leftFlare);

  const rightFlare = new THREE.Sprite(flareMat);
  rightFlare.position.set(0.92, 0.14, 5.45);
  rightFlare.scale.set(3.2, 3.2, 1);
  bodyPivot.add(rightFlare);

  // --- 9. Transonic Prandtl-Glauert Vapor Condensation Cone ---
  const vaporGeo = trackGeo(new THREE.ConeGeometry(5.6, 5.2, 24, 1, true));
  vaporGeo.rotateX(-Math.PI / 2);
  const vaporMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.vaporConeMap,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const vaporCone = new THREE.Mesh(vaporGeo, vaporMat);
  vaporCone.position.set(0, 0.2, 0.55);
  bodyPivot.add(vaporCone);

  // Brief hit/boost halo envelope
  const hitHaloGeo = trackGeo(new THREE.SphereGeometry(4.2, 16, 12));
  const hitHalo = new THREE.Mesh(hitHaloGeo, hitGlowMat);
  hitHalo.scale.set(1.5, 0.45, 1.85);
  hitHalo.position.set(0, 0.2, 0.6);
  bodyPivot.add(hitHalo);

  // Wingtip navigation lights (red port, green starboard)
  const navGeo = trackGeo(new THREE.SphereGeometry(0.18, 8, 8));
  const leftNavMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ff3b30' }));
  const rightNavMat = trackMat(new THREE.MeshBasicMaterial({ color: '#34d399' }));

  const leftNavLight = new THREE.Mesh(navGeo, leftNavMat);
  leftNavLight.position.set(-6.74, 0.18, 2.0);
  bodyPivot.add(leftNavLight);

  const rightNavLight = new THREE.Mesh(navGeo, rightNavMat);
  rightNavLight.position.set(6.74, 0.18, 2.0);
  bodyPivot.add(rightNavLight);

  // Anchors for wingtip contrails & slipstream
  const leftWingtipAnchor = new THREE.Object3D();
  leftWingtipAnchor.position.set(-6.72, 0.18, 3.6);
  bodyPivot.add(leftWingtipAnchor);

  const rightWingtipAnchor = new THREE.Object3D();
  rightWingtipAnchor.position.set(6.72, 0.18, 3.6);
  bodyPivot.add(rightWingtipAnchor);

  const exhaustAnchor = new THREE.Object3D();
  exhaustAnchor.position.set(0, 0.14, 5.8);
  bodyPivot.add(exhaustAnchor);

  const setLivery = (liveryId: LiveryId) => {
    preset = getLiveryPreset(liveryId);
    hullMat.color.set(preset.bodyHex);
    secondaryMat.color.set(preset.secondaryHex);
    accentMat.color.set(preset.accentHex);
    accentMat.emissive.set(preset.accentHex);
    stripeMat.color.set(preset.stripeHex);
    stripeMat.emissive.set(preset.stripeHex);
    canopyMat.color.set(preset.canopyTintHex);
    flameCoreMat.color.set(preset.afterburnerCoreHex);
    flameOuterMat.color.set(preset.afterburnerOuterHex);

    if (tailTex) tailTex.dispose();
    tailTex = createTailNumberTexture(preset.tailNumber, preset.accentHex);
    tailDecalMat.map = tailTex;
    tailDecalMat.needsUpdate = true;
  };

  const updateAnimation = ({
    time,
    rollInput,
    pitchInput,
    yawInput,
    afterburner,
    vaporCone: vaporAlpha,
    hitFlash,
    isDrafting,
  }: {
    time: number;
    rollInput: number;
    pitchInput: number;
    yawInput: number;
    afterburner: number;
    vaporCone: number;
    hitFlash: number;
    isDrafting: boolean;
  }) => {
    // Articulated aerodynamic control surfaces!
    leftFlaperon.rotation.x = THREE.MathUtils.clamp(rollInput * 0.48 + pitchInput * 0.2, -0.58, 0.58);
    rightFlaperon.rotation.x = THREE.MathUtils.clamp(-rollInput * 0.48 + pitchInput * 0.2, -0.58, 0.58);
    leftStabilator.rotation.x = THREE.MathUtils.clamp(-pitchInput * 0.36 + rollInput * 0.12, -0.45, 0.45);
    rightStabilator.rotation.x = THREE.MathUtils.clamp(-pitchInput * 0.36 - rollInput * 0.12, -0.45, 0.45);
    leftRudder.rotation.y = THREE.MathUtils.clamp(yawInput * 0.45, -0.5, 0.5);
    rightRudder.rotation.y = THREE.MathUtils.clamp(yawInput * 0.45, -0.5, 0.5);

    // Dual-layered flickering afterburner plumes
    const flicker = 0.92 + Math.sin(time * 52) * 0.08 + Math.cos(time * 79) * 0.05;
    const lenScale = (0.35 + afterburner * 1.15) * flicker;
    const radScale = 0.65 + afterburner * 0.32;
    leftAfterburnerCore.scale.set(radScale * 0.88, radScale * 0.88, lenScale * 0.88);
    rightAfterburnerCore.scale.set(radScale * 0.88, radScale * 0.88, lenScale * 0.88);
    leftAfterburnerOuter.scale.set(radScale * 1.08, radScale * 1.08, lenScale * 1.12);
    rightAfterburnerOuter.scale.set(radScale * 1.08, radScale * 1.08, lenScale * 1.12);
    flameOuterMat.opacity = THREE.MathUtils.clamp(0.28 + afterburner * 0.44, 0, 0.72);
    flameCoreMat.opacity = THREE.MathUtils.clamp(0.38 + afterburner * 0.52, 0, 0.9);

    // Mach shock diamonds pulse bright during boost/high throttle
    const diamondStrength = THREE.MathUtils.clamp((afterburner - 0.32) * 1.85, 0, 1);
    shockMat.opacity = diamondStrength * (0.76 + 0.24 * Math.sin(time * 40));
    for (let i = 0; i < shockDiamonds.length; i++) {
      const k = i % 3;
      const side = i < 3 ? -1 : 1;
      shockDiamonds[i].position.set(
        side * 0.92,
        0.14,
        5.55 + k * (0.62 + afterburner * 0.55) + Math.sin(time * 60 + k) * 0.08
      );
      shockDiamonds[i].visible = diamondStrength > 0.05;
    }

    // Twin nozzle heat flare halo scaling with throttle & boost
    const flareScale = (2.1 + afterburner * 2.8) * (0.94 + Math.sin(time * 48) * 0.06);
    leftFlare.scale.set(flareScale, flareScale, 1);
    rightFlare.scale.set(flareScale, flareScale, 1);
    flareMat.opacity = THREE.MathUtils.clamp(0.42 + afterburner * 0.45, 0, 0.88);
    flareMat.color.set(preset.afterburnerOuterHex);

    // Transonic vapor condensation cone
    vaporMat.opacity = THREE.MathUtils.clamp(vaporAlpha * 0.52, 0, 0.55);
    vaporCone.visible = vaporAlpha > 0.04;
    if (vaporCone.visible) {
      const pulse = 1 + Math.sin(time * 28) * 0.06;
      vaporCone.scale.set(pulse * (0.8 + vaporAlpha * 0.35), pulse * (0.8 + vaporAlpha * 0.35), 0.95 + vaporAlpha * 0.4);
      vaporCone.rotation.z = time * 4.5;
    }

    // Hit / boost / draft flash
    hitGlowMat.opacity = Math.min(0.38, hitFlash * 0.36 + (isDrafting ? 0.08 + Math.sin(time * 18) * 0.04 : 0));
    hitGlowMat.color.set(isDrafting ? '#38bdf8' : '#fef3c7');
    hitHalo.visible = hitGlowMat.opacity > 0.02;

    // Wingtip strobe blink
    const strobe = Math.sin(time * 9.5) > 0.82 ? 1.55 : 0.72;
    leftNavLight.scale.setScalar(strobe * 0.65);
    rightNavLight.scale.setScalar(strobe * 0.65);
  };

  const dispose = () => {
    for (const g of disposableGeos) g.dispose();
    for (const m of disposableMats) m.dispose();
    if (tailTex) tailTex.dispose();
  };

  return {
    root,
    bodyPivot,
    leftFlaperon,
    rightFlaperon,
    leftStabilator,
    rightStabilator,
    leftRudder,
    rightRudder,
    leftAfterburnerCore,
    rightAfterburnerCore,
    leftAfterburnerOuter,
    rightAfterburnerOuter,
    shockDiamonds,
    vaporCone,
    leftNavLight,
    rightNavLight,
    hitGlowMat,
    leftWingtipAnchor,
    rightWingtipAnchor,
    exhaustAnchor,
    tailNumMeshes,
    setLivery,
    updateAnimation,
    dispose,
  };
}
