import * as THREE from 'three';

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export interface ProceduralTexturePack {
  jetBump: THREE.CanvasTexture;
  jetRoughness: THREE.CanvasTexture;
  glassFacade: THREE.CanvasTexture;
  glassFacadeBump: THREE.CanvasTexture;
  cliffAlbedo: THREE.CanvasTexture;
  cliffBump: THREE.CanvasTexture;
  checkerBanner: THREE.CanvasTexture;
  boostChevron: THREE.CanvasTexture;
  softGlow: THREE.CanvasTexture;
  cloudPuff: THREE.CanvasTexture;
  flameGrad: THREE.CanvasTexture;
  vaporConeMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTexturePack {
  const aniso = Math.max(1, Math.min(8, maxAnisotropy));
  const disposable: THREE.Texture[] = [];

  const register = (tex: THREE.CanvasTexture, isColor: boolean, repeatX = 1, repeatY = 1) => {
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = aniso;
    tex.needsUpdate = true;
    disposable.push(tex);
    return tex;
  };

  // 1. Stealth jet metallic panel lines + rivets bump & roughness maps
  const [jbCanvas, jbCtx] = createCanvas(512);
  jbCtx.fillStyle = '#808080';
  jbCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 650; i++) {
    const y = Math.random() * 512;
    const v = 122 + Math.floor(Math.random() * 14);
    jbCtx.fillStyle = `rgb(${v},${v},${v})`;
    jbCtx.fillRect(0, y, 512, 1);
  }
  jbCtx.strokeStyle = '#383838';
  jbCtx.lineWidth = 2;
  for (let y = 64; y < 512; y += 64) {
    jbCtx.beginPath();
    jbCtx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 64) {
      jbCtx.lineTo(x + 32, y + (x % 128 === 0 ? 12 : -12));
      jbCtx.lineTo(x + 64, y);
    }
    jbCtx.stroke();
  }
  for (let x = 64; x < 512; x += 128) {
    jbCtx.beginPath();
    jbCtx.moveTo(x, 0);
    jbCtx.lineTo(x, 512);
    jbCtx.stroke();
  }
  jbCtx.fillStyle = '#505050';
  for (let y = 72; y < 512; y += 64) {
    for (let x = 16; x < 512; x += 28) {
      jbCtx.beginPath();
      jbCtx.arc(x, y, 1.4, 0, Math.PI * 2);
      jbCtx.fill();
    }
  }
  const jetBump = register(new THREE.CanvasTexture(jbCanvas), false, 2, 2);

  const [jrCanvas, jrCtx] = createCanvas(256);
  jrCtx.fillStyle = '#707070';
  jrCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 64) {
      const shade = 86 + Math.floor(Math.random() * 52);
      jrCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
      jrCtx.fillRect(x, y, 64, 32);
    }
  }
  const jetRoughness = register(new THREE.CanvasTexture(jrCanvas), false, 2, 2);

  // 2. Sleek modern architectural glass curtain-wall skyscraper facade
  const [gfCanvas, gfCtx] = createCanvas(512);
  const skyGrad = gfCtx.createLinearGradient(0, 0, 0, 512);
  skyGrad.addColorStop(0, '#1e3a5c');
  skyGrad.addColorStop(0.55, '#2b4a69');
  skyGrad.addColorStop(1, '#3b4a5e');
  gfCtx.fillStyle = skyGrad;
  gfCtx.fillRect(0, 0, 512, 512);

  // Fine reflective horizontal glass floor bands & subtle interior lights
  for (let row = 0; row < 32; row++) {
    const y = row * 16;
    // Spandrel metal band
    gfCtx.fillStyle = 'rgba(12, 22, 36, 0.78)';
    gfCtx.fillRect(0, y, 512, 4);

    for (let col = 0; col < 16; col++) {
      const x = col * 32;
      const rnd = Math.sin(row * 17.3 + col * 31.7) * 0.5 + 0.5;
      if (rnd > 0.87) {
        gfCtx.fillStyle = 'rgba(255, 212, 148, 0.55)';
        gfCtx.fillRect(x + 2, y + 4, 28, 11);
      } else if (rnd > 0.62) {
        gfCtx.fillStyle = 'rgba(148, 198, 232, 0.22)';
        gfCtx.fillRect(x + 2, y + 4, 28, 11);
      } else {
        gfCtx.fillStyle = 'rgba(18, 34, 54, 0.35)';
        gfCtx.fillRect(x + 2, y + 4, 28, 11);
      }
    }
  }
  // Crisp vertical steel mullions
  gfCtx.fillStyle = 'rgba(10, 18, 30, 0.85)';
  for (let col = 0; col < 16; col++) {
    gfCtx.fillRect(col * 32, 0, 2, 512);
  }
  // Subtle diagonal sunset reflection sheen across the glass tower
  const sheen = gfCtx.createLinearGradient(0, 0, 512, 512);
  sheen.addColorStop(0, 'rgba(255, 218, 168, 0.16)');
  sheen.addColorStop(0.45, 'rgba(255, 190, 130, 0.04)');
  sheen.addColorStop(1, 'rgba(120, 180, 240, 0.10)');
  gfCtx.fillStyle = sheen;
  gfCtx.fillRect(0, 0, 512, 512);
  const glassFacade = register(new THREE.CanvasTexture(gfCanvas), true, 1, 2);

  const [gfbCanvas, gfbCtx] = createCanvas(256);
  gfbCtx.fillStyle = '#d0d0d0';
  gfbCtx.fillRect(0, 0, 256, 256);
  gfbCtx.fillStyle = '#606060';
  for (let row = 0; row < 32; row++) {
    for (let col = 0; col < 16; col++) {
      gfbCtx.fillRect(col * 16 + 1, row * 8 + 2, 14, 5);
    }
  }
  const glassFacadeBump = register(new THREE.CanvasTexture(gfbCanvas), false, 1, 2);

  // 3. Natural coastal rock / basalt & warm granite strata
  const [clCanvas, clCtx] = createCanvas(512);
  clCtx.fillStyle = '#4e4844';
  clCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 3) {
    const wave = Math.sin(y * 0.035) * 14 + Math.cos(y * 0.11) * 9;
    const r = Math.min(255, Math.max(0, 88 + wave + (Math.random() - 0.5) * 14));
    const g = Math.min(255, Math.max(0, 77 + wave * 0.85 + (Math.random() - 0.5) * 12));
    const b = Math.min(255, Math.max(0, 68 + wave * 0.7 + (Math.random() - 0.5) * 10));
    clCtx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
    clCtx.fillRect(0, y, 512, 4);
  }
  // Vertical weathering fractures
  for (let i = 0; i < 240; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    clCtx.fillStyle = `rgba(34, 30, 28, ${0.12 + Math.random() * 0.22})`;
    clCtx.fillRect(x, y, 2 + Math.random() * 8, 22 + Math.random() * 68);
  }
  // Coastal pine / moss dusting along sunlit ledges
  for (let i = 0; i < 380; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 210;
    clCtx.fillStyle = `rgba(56, 86, 58, ${0.18 + Math.random() * 0.26})`;
    clCtx.fillRect(x, y, 12 + Math.random() * 26, 4 + Math.random() * 9);
  }
  const cliffAlbedo = register(new THREE.CanvasTexture(clCanvas), true, 2, 2);

  const [clbCanvas, clbCtx] = createCanvas(256);
  clbCtx.fillStyle = '#808080';
  clbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const shade = 55 + Math.floor(Math.random() * 145);
    clbCtx.fillStyle = `rgba(${shade},${shade},${shade},0.45)`;
    clbCtx.fillRect(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 24, 6 + Math.random() * 28);
  }
  const cliffBump = register(new THREE.CanvasTexture(clbCanvas), false, 2, 2);

  // 4. Start/Finish checkered racing banner
  const [ckCanvas, ckCtx] = createCanvas(512);
  const sq = 32;
  for (let y = 0; y < 512; y += sq) {
    for (let x = 0; x < 512; x += sq) {
      const dark = ((x / sq) + (y / sq)) % 2 === 0;
      ckCtx.fillStyle = dark ? '#0b1220' : '#f1f5f9';
      ckCtx.fillRect(x, y, sq, sq);
    }
  }
  ckCtx.fillStyle = '#f59e0b';
  ckCtx.fillRect(0, 0, 512, 24);
  ckCtx.fillRect(0, 488, 512, 24);
  const checkerBanner = register(new THREE.CanvasTexture(ckCanvas), true, 3, 1);

  // 5. Holographic boost chevron strip
  const [bcCanvas, bcCtx] = createCanvas(256);
  bcCtx.clearRect(0, 0, 256, 256);
  bcCtx.strokeStyle = '#38bdf8';
  bcCtx.lineWidth = 24;
  bcCtx.lineCap = 'round';
  bcCtx.lineJoin = 'round';
  for (let i = 0; i < 3; i++) {
    const y = 52 + i * 76;
    bcCtx.beginPath();
    bcCtx.moveTo(36, y + 40);
    bcCtx.lineTo(128, y - 16);
    bcCtx.lineTo(220, y + 40);
    bcCtx.stroke();
  }
  bcCtx.strokeStyle = '#fef3c7';
  bcCtx.lineWidth = 8;
  for (let i = 0; i < 3; i++) {
    const y = 52 + i * 76;
    bcCtx.beginPath();
    bcCtx.moveTo(52, y + 36);
    bcCtx.lineTo(128, y - 10);
    bcCtx.lineTo(204, y + 36);
    bcCtx.stroke();
  }
  const boostChevron = register(new THREE.CanvasTexture(bcCanvas), true, 1, 1);
  boostChevron.wrapS = THREE.ClampToEdgeWrapping;
  boostChevron.wrapT = THREE.RepeatWrapping;

  // 6. Soft radial glow texture
  const [sgCanvas, sgCtx] = createCanvas(128);
  const grad = sgCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.26, 'rgba(255,244,210,0.8)');
  grad.addColorStop(0.62, 'rgba(255,180,80,0.18)');
  grad.addColorStop(1, 'rgba(255,140,40,0)');
  sgCtx.fillStyle = grad;
  sgCtx.fillRect(0, 0, 128, 128);
  const softGlow = register(new THREE.CanvasTexture(sgCanvas), true, 1, 1);
  softGlow.wrapS = THREE.ClampToEdgeWrapping;
  softGlow.wrapT = THREE.ClampToEdgeWrapping;

  // 7. Billowing soft golden-hour cumulus cloud puff texture
  const [cpCanvas, cpCtx] = createCanvas(256);
  cpCtx.clearRect(0, 0, 256, 256);
  const lobes = [
    { x: 128, y: 140, r: 78 },
    { x: 78, y: 148, r: 60 },
    { x: 178, y: 146, r: 62 },
    { x: 108, y: 104, r: 54 },
    { x: 152, y: 108, r: 50 },
  ];
  for (const lb of lobes) {
    const cg = cpCtx.createRadialGradient(lb.x - 8, lb.y - 12, lb.r * 0.1, lb.x, lb.y, lb.r);
    cg.addColorStop(0, 'rgba(255, 248, 236, 0.92)');
    cg.addColorStop(0.55, 'rgba(255, 222, 188, 0.56)');
    cg.addColorStop(1, 'rgba(245, 178, 134, 0)');
    cpCtx.fillStyle = cg;
    cpCtx.beginPath();
    cpCtx.arc(lb.x, lb.y, lb.r, 0, Math.PI * 2);
    cpCtx.fill();
  }
  const cloudPuff = register(new THREE.CanvasTexture(cpCanvas), true, 1, 1);
  cloudPuff.wrapS = THREE.ClampToEdgeWrapping;
  cloudPuff.wrapT = THREE.ClampToEdgeWrapping;

  // 8. Soft fading afterburner plume alpha map
  const [fgCanvas, fgCtx] = createCanvas(128);
  const fGrad = fgCtx.createLinearGradient(0, 0, 0, 128);
  fGrad.addColorStop(0, 'rgba(255,255,255,1)');
  fGrad.addColorStop(0.28, 'rgba(255,245,220,0.88)');
  fGrad.addColorStop(0.68, 'rgba(255,190,110,0.34)');
  fGrad.addColorStop(1, 'rgba(255,130,40,0)');
  fgCtx.fillStyle = fGrad;
  fgCtx.fillRect(0, 0, 128, 128);
  const flameGrad = register(new THREE.CanvasTexture(fgCanvas), true, 1, 1);
  flameGrad.wrapS = THREE.ClampToEdgeWrapping;
  flameGrad.wrapT = THREE.ClampToEdgeWrapping;

  // 9. Prandtl-Glauert transonic vapor condensation cone gradient
  const [vcCanvas, vcCtx] = createCanvas(256);
  const vGrad = vcCtx.createLinearGradient(0, 0, 0, 256);
  vGrad.addColorStop(0, 'rgba(255,255,255,0)');
  vGrad.addColorStop(0.18, 'rgba(235,248,255,0.75)');
  vGrad.addColorStop(0.55, 'rgba(255,255,255,0.42)');
  vGrad.addColorStop(1, 'rgba(220,240,255,0)');
  vcCtx.fillStyle = vGrad;
  vcCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 42; i++) {
    vcCtx.fillStyle = `rgba(255,255,255,${0.12 + Math.random() * 0.2})`;
    vcCtx.fillRect(Math.random() * 256, 30 + Math.random() * 140, 2 + Math.random() * 6, 40 + Math.random() * 80);
  }
  const vaporConeMap = register(new THREE.CanvasTexture(vcCanvas), true, 2, 1);

  return {
    jetBump,
    jetRoughness,
    glassFacade,
    glassFacadeBump,
    cliffAlbedo,
    cliffBump,
    checkerBanner,
    boostChevron,
    softGlow,
    cloudPuff,
    flameGrad,
    vaporConeMap,
    dispose: () => {
      for (const t of disposable) t.dispose();
    },
  };
}

export function createTailNumberTexture(num: string, accentHex: string): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256);
  ctx.clearRect(0, 0, 256, 256);
  ctx.font = 'italic 700 132px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = '#090d16';
  ctx.lineWidth = 14;
  ctx.strokeText(num, 128, 128);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(num, 128, 128);
  ctx.fillStyle = accentHex;
  ctx.fillRect(54, 198, 148, 16);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
