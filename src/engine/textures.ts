import * as THREE from 'three';
import {
  EXPERIENCE_MILESTONES,
  PORTFOLIO_OWNER,
  PROJECT_CASE_STUDIES,
  SKILL_GROUPS,
} from '../data/portfolioData';
import { PortfolioZoneId } from '../types/portfolio';

export interface ForestTextureLibrary {
  terrainDetailMap: THREE.CanvasTexture;
  terrainBumpMap: THREE.CanvasTexture;
  logWallMap: THREE.CanvasTexture;
  logWallBump: THREE.CanvasTexture;
  shingleMap: THREE.CanvasTexture;
  shingleBump: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  bridgePlankMap: THREE.CanvasTexture;
  bridgePlankBump: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  cabinWindowMap: THREE.CanvasTexture;
  cabinWindowEmissive: THREE.CanvasTexture;
  tireTreadMap: THREE.CanvasTexture;
  tireTreadBump: THREE.CanvasTexture;
  helipadMap: THREE.CanvasTexture;
  crateMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  fireflyGlowMap: THREE.CanvasTexture;
  tigerFurMap: THREE.CanvasTexture;
  elephantHideMap: THREE.CanvasTexture;
  deerCoatMap: THREE.CanvasTexture;
  lionCoatMap: THREE.CanvasTexture;
  broadleafBranchMap: THREE.CanvasTexture;
  pineFrondMap: THREE.CanvasTexture;
  fernFrondMap: THREE.CanvasTexture;
  plowedSoilMap: THREE.CanvasTexture;
  plowedSoilBump: THREE.CanvasTexture;
  skidMarkMap: THREE.CanvasTexture;
  dispose: () => void;
}

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function hash2d(x: number, y: number, seed = 1337): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  clamp = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(anisotropy, 8);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createForestTextureLibrary(maxAnisotropy: number): ForestTextureLibrary {
  const all: THREE.CanvasTexture[] = [];
  const reg = (t: THREE.CanvasTexture) => {
    all.push(t);
    return t;
  };

  // 1. High-Detail Organic Forest Floor Micro-Texture (multiplied cleanly with vertex colors!)
  const [terC, ter] = createCanvas(512, 512);
  const [terBC, terB] = createCanvas(256, 256);
  ter.fillStyle = '#dcdcd8';
  ter.fillRect(0, 0, 512, 512);
  terB.fillStyle = '#808080';
  terB.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 24000; i++) {
    const x = hash2d(i, 1, 17) * 512;
    const y = hash2d(i, 2, 17) * 512;
    const r = hash2d(i, 3, 17);
    const v = 186 + Math.floor(r * 66);
    ter.fillStyle = `rgb(${v}, ${v + 2}, ${v - 4})`;
    ter.fillRect(x, y, 2 + (r > 0.7 ? 2 : 0), 2);
  }
  for (let i = 0; i < 3600; i++) {
    const x = hash2d(i, 4, 29) * 512;
    const y = hash2d(i, 5, 29) * 512;
    const ang = hash2d(i, 6, 29) * Math.PI;
    const len = 3 + hash2d(i, 7, 29) * 5;
    ter.strokeStyle = hash2d(i, 8, 29) > 0.5 ? 'rgba(255,255,250,0.16)' : 'rgba(95,95,85,0.16)';
    ter.lineWidth = 1;
    ter.beginPath();
    ter.moveTo(x, y);
    ter.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ter.stroke();

    if (i < 1800) {
      const bx = x * 0.5;
      const by = y * 0.5;
      terB.fillStyle = hash2d(i, 9, 29) > 0.5 ? '#b8b8b8' : '#585858';
      terB.fillRect(bx, by, 2, 2);
    }
  }
  const terrainDetailMap = reg(finalizeTexture(terC, maxAnisotropy, true, 36, 36));
  const terrainBumpMap = reg(finalizeTexture(terBC, maxAnisotropy, false, 36, 36));

  // 2. Stacked Timber Log Wall Texture + Cylindrical Log Bump Map (512x512)
  const [logC, log] = createCanvas(512, 512);
  const [logBC, logB] = createCanvas(256, 256);
  const logCount = 8;
  const logH = 512 / logCount;
  for (let i = 0; i < logCount; i++) {
    const y0 = i * logH;
    const shadeShift = Math.floor((hash2d(i, 1, 71) - 0.5) * 18);
    const grad = log.createLinearGradient(0, y0, 0, y0 + logH);
    grad.addColorStop(0.0, '#3a2314');
    grad.addColorStop(0.12, `rgb(${128 + shadeShift}, ${83 + shadeShift}, ${49 + shadeShift})`);
    grad.addColorStop(0.42, `rgb(${156 + shadeShift}, ${106 + shadeShift}, ${64 + shadeShift})`);
    grad.addColorStop(0.84, `rgb(${112 + shadeShift}, ${71 + shadeShift}, ${41 + shadeShift})`);
    grad.addColorStop(1.0, '#2a180d');
    log.fillStyle = grad;
    log.fillRect(0, y0, 512, logH);

    log.fillStyle = '#c8baa2';
    log.fillRect(0, y0 + logH - 4, 512, 3);

    for (let g = 0; g < 16; g++) {
      const gy = y0 + 6 + hash2d(i, g, 91) * (logH - 14);
      log.strokeStyle = g % 2 === 0 ? 'rgba(55, 28, 12, 0.22)' : 'rgba(210, 160, 110, 0.14)';
      log.lineWidth = 1.2;
      log.beginPath();
      log.moveTo(0, gy);
      log.bezierCurveTo(
        170,
        gy + (hash2d(i, g + 20, 91) - 0.5) * 8,
        340,
        gy + (hash2d(i, g + 40, 91) - 0.5) * 8,
        512,
        gy,
      );
      log.stroke();
    }

    const by0 = i * (256 / logCount);
    const bH = 256 / logCount;
    const bGrad = logB.createLinearGradient(0, by0, 0, by0 + bH);
    bGrad.addColorStop(0, '#202020');
    bGrad.addColorStop(0.45, '#efefef');
    bGrad.addColorStop(1, '#202020');
    logB.fillStyle = bGrad;
    logB.fillRect(0, by0, 256, bH);
  }
  const logWallMap = reg(finalizeTexture(logC, maxAnisotropy, true, 1.5, 1));
  const logWallBump = reg(finalizeTexture(logBC, maxAnisotropy, false, 1.5, 1));

  // 3. Cedar Shake Roof Shingles (512x512)
  const [shC, sh] = createCanvas(512, 512);
  const [shBC, shB] = createCanvas(256, 256);
  sh.fillStyle = '#3d2c24';
  sh.fillRect(0, 0, 512, 512);
  shB.fillStyle = '#505050';
  shB.fillRect(0, 0, 256, 256);
  const shRows = 10;
  const shCols = 8;
  const shRowH = 512 / shRows;
  const shColW = 512 / shCols;
  for (let r = 0; r < shRows; r++) {
    const off = (r % 2) * (shColW * 0.5);
    for (let c = -1; c <= shCols; c++) {
      const x = c * shColW + off;
      const y = r * shRowH;
      const tone = Math.floor((hash2d(c + 10, r + 10, 103) - 0.5) * 28);
      const moss = hash2d(c + 5, r + 5, 205) > 0.82;
      sh.fillStyle = moss
        ? `rgb(${76 + tone}, ${86 + tone}, ${60 + tone})`
        : `rgb(${94 + tone}, ${64 + tone}, ${48 + tone})`;
      sh.fillRect(x + 2, y + 2, shColW - 4, shRowH - 3);
      sh.fillStyle = 'rgba(20,12,8,0.45)';
      sh.fillRect(x, y + shRowH - 4, shColW, 4);

      shB.fillStyle = '#c8c8c8';
      shB.fillRect((x + 2) * 0.5, (y + 2) * 0.5, (shColW - 4) * 0.5, (shRowH - 5) * 0.5);
    }
  }
  const shingleMap = reg(finalizeTexture(shC, maxAnisotropy, true, 2, 2));
  const shingleBump = reg(finalizeTexture(shBC, maxAnisotropy, false, 2, 2));

  // 4. River Stone Masonry (512x512)
  const [stC, st] = createCanvas(512, 512);
  const [stBC, stB] = createCanvas(256, 256);
  st.fillStyle = '#59554e';
  st.fillRect(0, 0, 512, 512);
  stB.fillStyle = '#282828';
  stB.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) {
    const y = r * 64;
    let x = (r % 2) * -28;
    for (let k = 0; k < 9; k++) {
      const w = 52 + Math.floor(hash2d(k, r, 307) * 44);
      const h = 54;
      const v = 104 + Math.floor(hash2d(k + 3, r + 7, 307) * 48);
      const warm = Math.floor((hash2d(k + 9, r, 307) - 0.5) * 16);
      st.fillStyle = `rgb(${v + warm}, ${v + warm - 3}, ${v - 7})`;
      st.beginPath();
      st.roundRect(x + 3, y + 4, w - 6, h, 10);
      st.fill();

      stB.fillStyle = '#d4d4d4';
      stB.beginPath();
      stB.roundRect((x + 4) * 0.5, (y + 5) * 0.5, (w - 8) * 0.5, (h - 2) * 0.5, 5);
      stB.fill();
      x += w;
    }
  }
  const stoneMap = reg(finalizeTexture(stC, maxAnisotropy, true, 1.5, 1.5));
  const stoneBump = reg(finalizeTexture(stBC, maxAnisotropy, false, 1.5, 1.5));

  // 5. Weathered Timber Bridge Planks (512x512)
  const [bpC, bp] = createCanvas(512, 512);
  const [bpBC, bpB] = createCanvas(256, 256);
  bp.fillStyle = '#2e2015';
  bp.fillRect(0, 0, 512, 512);
  bpB.fillStyle = '#262626';
  bpB.fillRect(0, 0, 256, 256);
  const plankCount = 12;
  const pw = 512 / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const x = i * pw;
    const tone = Math.floor((hash2d(i, 2, 419) - 0.5) * 24);
    bp.fillStyle = `rgb(${132 + tone}, ${96 + tone}, ${66 + tone})`;
    bp.fillRect(x + 2, 0, pw - 4, 512);
    bp.fillStyle = 'rgba(42, 26, 14, 0.25)';
    for (let g = 0; g < 6; g++) {
      bp.fillRect(x + 5 + g * 5, 0, 1.5, 512);
    }
    bp.fillStyle = '#2b2826';
    for (const ny of [48, 256, 464]) {
      bp.beginPath();
      bp.arc(x + pw * 0.5, ny, 3, 0, Math.PI * 2);
      bp.fill();
    }
    bpB.fillStyle = '#cfcfcf';
    bpB.fillRect((x + 2) * 0.5, 0, (pw - 4) * 0.5, 256);
  }
  const bridgePlankMap = reg(finalizeTexture(bpC, maxAnisotropy, true, 3, 1));
  const bridgePlankBump = reg(finalizeTexture(bpBC, maxAnisotropy, false, 3, 1));

  // 6. Natural Pine & Oak Bark Texture (256x256)
  const [bkC, bk] = createCanvas(256, 256);
  bk.fillStyle = '#4a3322';
  bk.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const x = hash2d(i, 1, 511) * 256;
    const y = hash2d(i, 2, 511) * 256;
    const w = 3 + hash2d(i, 3, 511) * 7;
    const h = 18 + hash2d(i, 4, 511) * 44;
    const shade = Math.floor((hash2d(i, 5, 511) - 0.5) * 32);
    bk.fillStyle = `rgb(${78 + shade}, ${54 + shade}, ${38 + shade})`;
    bk.fillRect(x, y, w, h);
  }
  const barkMap = reg(finalizeTexture(bkC, maxAnisotropy, true, 1, 2));

  // 7. Barn / Farmhouse Window Albedo + Warm Hearth Night Emissive Map (256x256)
  const [winC, win] = createCanvas(256, 256);
  const [winEC, winE] = createCanvas(256, 256);
  win.fillStyle = '#452b19';
  win.fillRect(0, 0, 256, 256);
  winE.fillStyle = '#000000';
  winE.fillRect(0, 0, 256, 256);

  const wGrad = win.createLinearGradient(20, 20, 236, 236);
  wGrad.addColorStop(0, '#506f85');
  wGrad.addColorStop(0.55, '#2b3f4f');
  wGrad.addColorStop(1, '#1a2733');
  win.fillStyle = wGrad;
  win.fillRect(20, 20, 216, 216);

  const eGrad = winE.createRadialGradient(128, 136, 12, 128, 128, 135);
  eGrad.addColorStop(0, '#fff3c4');
  eGrad.addColorStop(0.55, '#ffbe5c');
  eGrad.addColorStop(1, '#d97724');
  winE.fillStyle = eGrad;
  winE.fillRect(22, 22, 212, 212);

  win.fillStyle = '#3f2616';
  win.fillRect(120, 16, 16, 224);
  win.fillRect(16, 120, 224, 16);
  winE.fillStyle = '#000000';
  winE.fillRect(120, 16, 16, 224);
  winE.fillRect(16, 120, 224, 16);

  const cabinWindowMap = reg(finalizeTexture(winC, maxAnisotropy, true, 1, 1, true));
  const cabinWindowEmissive = reg(finalizeTexture(winEC, maxAnisotropy, true, 1, 1, true));

  // 8. Deep Off-Road 4x4 Tire Tread Albedo & Bump (256x256)
  const [trC, tr] = createCanvas(256, 256);
  const [trBC, trB] = createCanvas(256, 256);
  tr.fillStyle = '#191b1e';
  tr.fillRect(0, 0, 256, 256);
  trB.fillStyle = '#303030';
  trB.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    tr.fillStyle = '#292c31';
    trB.fillStyle = '#ececec';
    tr.fillRect(12, y + 4, 78, 18);
    tr.fillRect(166, y + 14, 78, 18);
    tr.fillRect(102, y + 2, 52, 20);
    trB.fillRect(12, y + 4, 78, 18);
    trB.fillRect(166, y + 14, 78, 18);
    trB.fillRect(102, y + 2, 52, 20);
  }
  const tireTreadMap = reg(finalizeTexture(trC, maxAnisotropy, true, 1, 4));
  const tireTreadBump = reg(finalizeTexture(trBC, maxAnisotropy, false, 1, 4));

  // 9. Woodland Stone Helipad Texture (512x512)
  const [hpC, hp] = createCanvas(512, 512);
  hp.fillStyle = '#4f4d49';
  hp.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6000; i++) {
    const x = hash2d(i, 1, 809) * 512;
    const y = hash2d(i, 2, 809) * 512;
    const v = 64 + Math.floor(hash2d(i, 3, 809) * 30);
    hp.fillStyle = `rgb(${v},${v - 1},${v - 3})`;
    hp.fillRect(x, y, 2, 2);
  }
  hp.strokeStyle = '#f5b83d';
  hp.lineWidth = 18;
  hp.beginPath();
  hp.arc(256, 256, 198, 0, Math.PI * 2);
  hp.stroke();
  hp.fillStyle = '#f5f1eb';
  hp.fillRect(168, 146, 36, 220);
  hp.fillRect(308, 146, 36, 220);
  hp.fillRect(168, 238, 176, 36);
  const helipadMap = reg(finalizeTexture(hpC, maxAnisotropy, true, 1, 1, true));

  // 10. Wooden Supply Crate Texture (256x256)
  const [crC, cr] = createCanvas(256, 256);
  cr.fillStyle = '#a87642';
  cr.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    cr.fillStyle = (y / 32) % 2 === 0 ? '#9c6b39' : '#b2804c';
    cr.fillRect(0, y, 256, 30);
    cr.fillStyle = '#5c3b19';
    cr.fillRect(0, y + 30, 256, 2);
  }
  cr.strokeStyle = '#754d23';
  cr.lineWidth = 20;
  cr.strokeRect(10, 10, 236, 236);
  cr.beginPath();
  cr.moveTo(20, 20);
  cr.lineTo(236, 236);
  cr.stroke();
  const crateMap = reg(finalizeTexture(crC, maxAnisotropy, true, 1, 1));

  // 11. Soft Contact Shadow Radial Alpha Map (128x128)
  const [csC, cs] = createCanvas(128, 128);
  const cGrad = cs.createRadialGradient(64, 64, 14, 64, 64, 62);
  cGrad.addColorStop(0, 'rgba(10, 14, 10, 0.72)');
  cGrad.addColorStop(0.58, 'rgba(10, 14, 10, 0.34)');
  cGrad.addColorStop(1, 'rgba(10, 14, 10, 0)');
  cs.fillStyle = cGrad;
  cs.fillRect(0, 0, 128, 128);
  const contactShadowMap = reg(finalizeTexture(csC, maxAnisotropy, true, 1, 1, true));

  // 12. Luminous Firefly Radial Glow Sprite (64x64)
  const [ffC, ff] = createCanvas(64, 64);
  const fGrad = ff.createRadialGradient(32, 32, 2, 32, 32, 30);
  fGrad.addColorStop(0, 'rgba(255, 255, 224, 1)');
  fGrad.addColorStop(0.28, 'rgba(217, 255, 110, 0.92)');
  fGrad.addColorStop(0.65, 'rgba(163, 230, 53, 0.28)');
  fGrad.addColorStop(1, 'rgba(163, 230, 53, 0)');
  ff.fillStyle = fGrad;
  ff.fillRect(0, 0, 64, 64);
  const fireflyGlowMap = reg(finalizeTexture(ffC, maxAnisotropy, true, 1, 1, true));

  // 13. Realistic Bengal Tiger Striped Fur Texture (256x256)
  const [tgC, tg] = createCanvas(256, 256);
  const tgGrad = tg.createLinearGradient(0, 0, 0, 256);
  tgGrad.addColorStop(0, '#c45b18');
  tgGrad.addColorStop(0.55, '#df7926');
  tgGrad.addColorStop(0.85, '#e8a85c');
  tgGrad.addColorStop(1, '#f4ebd9');
  tg.fillStyle = tgGrad;
  tg.fillRect(0, 0, 256, 256);
  for (let s = 0; s < 14; s++) {
    const sx = (s / 14) * 256 + (hash2d(s, 1, 911) - 0.5) * 10;
    tg.strokeStyle = '#181412';
    tg.lineWidth = 4.5 + hash2d(s, 2, 911) * 5;
    tg.lineCap = 'round';
    tg.beginPath();
    tg.moveTo(sx, 0);
    tg.bezierCurveTo(
      sx + (hash2d(s, 3, 911) - 0.5) * 24,
      78,
      sx + (hash2d(s, 4, 911) - 0.5) * 24,
      152,
      sx + (hash2d(s, 5, 911) - 0.5) * 18,
      205 + hash2d(s, 6, 911) * 35,
    );
    tg.stroke();
  }
  const tigerFurMap = reg(finalizeTexture(tgC, maxAnisotropy, true, 1, 1));

  // 14. Realistic Wrinkled Elephant Hide Texture (256x256)
  const [elC, el] = createCanvas(256, 256);
  el.fillStyle = '#6f6c68';
  el.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = hash2d(i, 1, 933) * 256;
    const y = hash2d(i, 2, 933) * 256;
    const v = 90 + Math.floor(hash2d(i, 3, 933) * 44);
    el.fillStyle = `rgb(${v},${v - 2},${v - 5})`;
    el.fillRect(x, y, 2, 2);
  }
  for (let w = 0; w < 65; w++) {
    const wy = hash2d(w, 4, 933) * 256;
    el.strokeStyle = w % 2 === 0 ? 'rgba(42,39,36,0.34)' : 'rgba(155,150,144,0.22)';
    el.lineWidth = 1.4;
    el.beginPath();
    el.moveTo(0, wy);
    el.bezierCurveTo(
      85,
      wy + (hash2d(w, 5, 933) - 0.5) * 14,
      170,
      wy + (hash2d(w, 6, 933) - 0.5) * 14,
      256,
      wy,
    );
    el.stroke();
  }
  const elephantHideMap = reg(finalizeTexture(elC, maxAnisotropy, true, 2, 2));

  // 15. Realistic Forest Deer Coat Texture with Soft Dappled Spots (256x256)
  const [drC, dr] = createCanvas(256, 256);
  const drGrad = dr.createLinearGradient(0, 0, 0, 256);
  drGrad.addColorStop(0, '#784e2d');
  drGrad.addColorStop(0.55, '#9d6a3f');
  drGrad.addColorStop(0.88, '#c7a47b');
  drGrad.addColorStop(1, '#e8dcc8');
  dr.fillStyle = drGrad;
  dr.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 38; i++) {
    const x = hash2d(i, 1, 955) * 256;
    const y = 26 + hash2d(i, 2, 955) * 115;
    dr.fillStyle = 'rgba(242, 228, 204, 0.45)';
    dr.beginPath();
    dr.ellipse(x, y, 4.5 + hash2d(i, 3, 955) * 4, 3 + hash2d(i, 4, 955) * 2.5, 0, 0, Math.PI * 2);
    dr.fill();
  }
  const deerCoatMap = reg(finalizeTexture(drC, maxAnisotropy, true, 1, 1));

  // 16. Realistic Lion Golden-Tawny Fur Texture (256x256)
  const [lnC, ln] = createCanvas(256, 256);
  const lnGrad = ln.createLinearGradient(0, 0, 0, 256);
  lnGrad.addColorStop(0, '#b5843e');
  lnGrad.addColorStop(0.6, '#d1a054');
  lnGrad.addColorStop(1, '#ebd4a7');
  ln.fillStyle = lnGrad;
  ln.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const x = hash2d(i, 1, 977) * 256;
    const y = hash2d(i, 2, 977) * 256;
    ln.fillStyle = hash2d(i, 3, 977) > 0.5 ? 'rgba(255,235,195,0.16)' : 'rgba(110,72,25,0.16)';
    ln.fillRect(x, y, 3, 1.5);
  }
  const lionCoatMap = reg(finalizeTexture(lnC, maxAnisotropy, true, 1, 1));

  // 17. REALISTIC BROADLEAF TREE LEAF CLUSTER TEXTURE (Alpha-tested 512x512)
  // Painted in crisp neutral luminance so per-instance green / autumn / sakura / snow colors tint organically!
  const [blC, bl] = createCanvas(512, 512);
  bl.clearRect(0, 0, 512, 512);

  // Subtle inner woody twigs anchoring the leaf spray
  bl.strokeStyle = 'rgba(72, 52, 34, 0.92)';
  bl.lineCap = 'round';
  const twigs: [number, number, number, number, number][] = [
    [256, 488, 256, 128, 9],
    [256, 370, 118, 236, 5.5],
    [256, 355, 396, 224, 5.5],
    [256, 256, 128, 134, 4.5],
    [256, 246, 386, 126, 4.5],
    [256, 175, 212, 74, 3.5],
    [256, 175, 306, 78, 3.5],
  ];
  for (const [x0, y0, x1, y1, lw] of twigs) {
    bl.lineWidth = lw;
    bl.beginPath();
    bl.moveTo(x0, y0);
    bl.quadraticCurveTo((x0 + x1) * 0.5 + (x1 > x0 ? -16 : 16), (y0 + y1) * 0.5 + 12, x1, y1);
    bl.stroke();
  }

  // Draw 64 realistic veined serrated broadleaf leaves radiating around the twigs
  const drawLeaf = (cx: number, cy: number, ang: number, len: number, wid: number, bright: number) => {
    bl.save();
    bl.translate(cx, cy);
    bl.rotate(ang);
    const lGrad = bl.createLinearGradient(0, 0, 0, -len);
    const r0 = Math.round(148 * bright);
    const g0 = Math.round(174 * bright);
    const b0 = Math.round(142 * bright);
    const r1 = Math.round(234 * bright);
    const g1 = Math.round(248 * bright);
    const b1 = Math.round(224 * bright);
    lGrad.addColorStop(0, `rgb(${r0},${g0},${b0})`);
    lGrad.addColorStop(0.65, `rgb(${Math.round((r0 + r1) * 0.52)},${Math.round((g0 + g1) * 0.52)},${Math.round((b0 + b1) * 0.52)})`);
    lGrad.addColorStop(1, `rgb(${r1},${g1},${b1})`);

    bl.fillStyle = lGrad;
    bl.beginPath();
    bl.moveTo(0, 0);
    bl.bezierCurveTo(-wid * 1.15, -len * 0.28, -wid * 0.85, -len * 0.78, 0, -len);
    bl.bezierCurveTo(wid * 0.85, -len * 0.78, wid * 1.15, -len * 0.28, 0, 0);
    bl.closePath();
    bl.fill();

    // Central midrib & lateral leaf veins
    bl.strokeStyle = `rgba(255, 255, 245, ${0.26 * bright})`;
    bl.lineWidth = 1.6;
    bl.beginPath();
    bl.moveTo(0, -3);
    bl.lineTo(0, -len * 0.88);
    bl.stroke();

    bl.lineWidth = 1.0;
    for (let v = 0.25; v <= 0.75; v += 0.25) {
      bl.beginPath();
      bl.moveTo(0, -len * v);
      bl.lineTo(-wid * 0.52, -len * (v + 0.14));
      bl.moveTo(0, -len * v);
      bl.lineTo(wid * 0.52, -len * (v + 0.14));
      bl.stroke();
    }
    bl.restore();
  };

  for (let i = 0; i < 68; i++) {
    const r = Math.sqrt(hash2d(i, 1, 1101)) * 186;
    const th = hash2d(i, 2, 1101) * Math.PI * 2;
    const lx = 256 + Math.cos(th) * r * 1.06;
    const ly = 248 + Math.sin(th) * r * 1.04;
    if (lx < 42 || lx > 470 || ly < 42 || ly > 455) continue;
    const outAng = Math.atan2(ly - 265, lx - 256) + Math.PI * 0.5 + (hash2d(i, 3, 1101) - 0.5) * 0.9;
    const len = 56 + hash2d(i, 4, 1101) * 44;
    const wid = len * (0.42 + hash2d(i, 5, 1101) * 0.14);
    const bright = 0.74 + hash2d(i, 6, 1101) * 0.34;
    drawLeaf(lx, ly, outAng, len, wid, bright);
  }
  const broadleafBranchMap = reg(finalizeTexture(blC, maxAnisotropy, true, 1, 1, true));

  // 18. REALISTIC CONIFER PINE / SPRUCE NEEDLE BOUGH TEXTURE (Alpha-tested 512x512)
  // Base of branch at bottom-center (256, 500), fanning outward to feathery pine-needle sprays at top!
  const [pnC, pn] = createCanvas(512, 512);
  pn.clearRect(0, 0, 512, 512);

  // Woody central bough stem + forked side shoots
  pn.strokeStyle = '#5c4028';
  pn.lineCap = 'round';
  pn.lineWidth = 10;
  pn.beginPath();
  pn.moveTo(256, 502);
  pn.lineTo(256, 62);
  pn.stroke();

  const pineBranches: [number, number, number, number][] = [
    [256, 445, 76, 305],
    [256, 445, 436, 305],
    [256, 360, 62, 200],
    [256, 360, 450, 200],
    [256, 272, 100, 120],
    [256, 272, 412, 120],
    [256, 186, 152, 68],
    [256, 186, 360, 68],
    [256, 488, 256, 34],
  ];

  // Draw dense feathery pine needles along every shoot
  for (let bIdx = 0; bIdx < pineBranches.length; bIdx++) {
    const [x0, y0, x1, y1] = pineBranches[bIdx];
    const bAng = Math.atan2(y1 - y0, x1 - x0);
    const bLen = Math.hypot(x1 - x0, y1 - y0);

    pn.strokeStyle = '#62462d';
    pn.lineWidth = bIdx === 8 ? 8 : 5;
    pn.beginPath();
    pn.moveTo(x0, y0);
    pn.lineTo(x1, y1);
    pn.stroke();

    const needlePairs = Math.floor(bLen / 4.2);
    for (let n = 0; n < needlePairs; n++) {
      const t = n / Math.max(1, needlePairs - 1);
      const sx = x0 + (x1 - x0) * t;
      const sy = y0 + (y1 - y0) * t;
      const nLen = (32 + hash2d(n, bIdx, 1207) * 26) * (1 - t * 0.36);

      for (const side of [-1, 1]) {
        const spread = side * (0.42 + hash2d(n + 50, bIdx + side * 7, 1207) * 0.45);
        const ang = bAng + spread;
        const bright = 0.72 + t * 0.24 + hash2d(n + 9, bIdx, 1207) * 0.16;
        const r = Math.min(255, Math.round(176 * bright));
        const g = Math.min(255, Math.round(212 * bright));
        const b = Math.min(255, Math.round(174 * bright));
        pn.strokeStyle = `rgb(${r},${g},${b})`;
        pn.lineWidth = 3.2;
        pn.beginPath();
        pn.moveTo(sx, sy);
        pn.lineTo(sx + Math.cos(ang) * nLen, sy + Math.sin(ang) * nLen);
        pn.stroke();
      }
    }
  }
  const pineFrondMap = reg(finalizeTexture(pnC, maxAnisotropy, true, 1, 1, true));

  // 19. REALISTIC WOODLAND FERN FROND TEXTURE (Alpha-tested 256x256)
  const [frC, fr] = createCanvas(256, 256);
  fr.clearRect(0, 0, 256, 256);
  fr.strokeStyle = '#a8c98e';
  fr.lineWidth = 4;
  fr.beginPath();
  fr.moveTo(128, 250);
  fr.quadraticCurveTo(126, 120, 128, 12);
  fr.stroke();
  for (let i = 0; i < 18; i++) {
    const t = i / 17;
    const y = 236 - t * 212;
    const w = Math.sin(Math.pow(t, 0.72) * Math.PI) * 96 + 8;
    const bright = 0.78 + t * 0.25;
    fr.fillStyle = `rgb(${Math.round(165 * bright)},${Math.round(216 * bright)},${Math.round(140 * bright)})`;
    for (const side of [-1, 1]) {
      fr.beginPath();
      fr.moveTo(128, y);
      fr.quadraticCurveTo(128 + side * w * 0.6, y - 10, 128 + side * w, y - 14);
      fr.quadraticCurveTo(128 + side * w * 0.55, y + 4, 128, y + 6);
      fr.closePath();
      fr.fill();
    }
  }
  const fernFrondMap = reg(finalizeTexture(frC, maxAnisotropy, true, 1, 1, true));

  // 20. PLOWED AGRICULTURAL FARMLAND SOIL FURROWS (512x512 + Bump)
  const [psC, ps] = createCanvas(512, 512);
  const [psBC, psB] = createCanvas(256, 256);
  const furrowCount = 12;
  const fW = 512 / furrowCount;
  for (let f = 0; f < furrowCount; f++) {
    const x0 = f * fW;
    const grad = ps.createLinearGradient(x0, 0, x0 + fW, 0);
    grad.addColorStop(0.0, '#362315');
    grad.addColorStop(0.28, '#5b3c25');
    grad.addColorStop(0.5, '#6e4a2f');
    grad.addColorStop(0.72, '#563922');
    grad.addColorStop(1.0, '#332013');
    ps.fillStyle = grad;
    ps.fillRect(x0, 0, fW + 1, 512);

    const bx0 = f * (256 / furrowCount);
    const bw = 256 / furrowCount;
    const bGrad = psB.createLinearGradient(bx0, 0, bx0 + bw, 0);
    bGrad.addColorStop(0.0, '#1e1e1e');
    bGrad.addColorStop(0.5, '#ebebeb');
    bGrad.addColorStop(1.0, '#1e1e1e');
    psB.fillStyle = bGrad;
    psB.fillRect(bx0, 0, bw + 1, 256);
  }
  // Organic soil clods & pebbles
  for (let i = 0; i < 6500; i++) {
    const x = hash2d(i, 1, 1301) * 512;
    const y = hash2d(i, 2, 1301) * 512;
    const dark = hash2d(i, 3, 1301) > 0.5;
    ps.fillStyle = dark ? 'rgba(30,18,10,0.28)' : 'rgba(135,98,64,0.22)';
    ps.fillRect(x, y, 2.5, 2.5);
  }
  const plowedSoilMap = reg(finalizeTexture(psC, maxAnisotropy, true, 3, 2));
  const plowedSoilBump = reg(finalizeTexture(psBC, maxAnisotropy, false, 3, 2));

  // 21. DYNAMIC TIRE SKID MARK & TREAD RUT ALPHA TEXTURE (128x256)
  const [skC, sk] = createCanvas(128, 256);
  sk.clearRect(0, 0, 128, 256);
  // Subtle recessed dark mud/rubber base trough with softer edges
  const baseTrackGrad = sk.createLinearGradient(0, 0, 128, 0);
  baseTrackGrad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  baseTrackGrad.addColorStop(0.14, 'rgba(255,255,255,0.42)');
  baseTrackGrad.addColorStop(0.5, 'rgba(255,255,255,0.62)');
  baseTrackGrad.addColorStop(0.86, 'rgba(255,255,255,0.42)');
  baseTrackGrad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  sk.fillStyle = baseTrackGrad;
  sk.fillRect(0, 0, 128, 256);

  // Chunky off-road chevron tire lug imprints
  sk.fillStyle = 'rgba(255,255,255,0.92)';
  for (let y = 0; y < 256; y += 28) {
    // Left angled lug
    sk.beginPath();
    sk.moveTo(16, y + 4);
    sk.lineTo(58, y + 10);
    sk.lineTo(58, y + 20);
    sk.lineTo(16, y + 14);
    sk.closePath();
    sk.fill();

    // Right offset angled lug
    sk.beginPath();
    sk.moveTo(112, y + 14);
    sk.lineTo(70, y + 20);
    sk.lineTo(70, y + 10);
    sk.lineTo(112, y + 4);
    sk.closePath();
    sk.fill();
  }
  const skidMarkMap = reg(finalizeTexture(skC, maxAnisotropy, false, 1, 1));

  return {
    terrainDetailMap,
    terrainBumpMap,
    logWallMap,
    logWallBump,
    shingleMap,
    shingleBump,
    stoneMap,
    stoneBump,
    bridgePlankMap,
    bridgePlankBump,
    barkMap,
    cabinWindowMap,
    cabinWindowEmissive,
    tireTreadMap,
    tireTreadBump,
    helipadMap,
    crateMap,
    contactShadowMap,
    fireflyGlowMap,
    tigerFurMap,
    elephantHideMap,
    deerCoatMap,
    lionCoatMap,
    broadleafBranchMap,
    pineFrondMap,
    fernFrondMap,
    plowedSoilMap,
    plowedSoilBump,
    skidMarkMap,
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}

/**
 * Helper to draw wrapped text cleanly onto an HTML5 Canvas for high-res 3D Flex Billboards.
 */
function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 4,
): number {
  const words = text.split(' ');
  let line = '';
  let currY = y;
  let count = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, currY);
      line = words[i];
      currY += lineHeight;
      count++;
      if (count >= maxLines - 1) break;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, currY);
    currY += lineHeight;
  }
  return currY;
}

/**
 * Generates high-resolution 1024x560 outdoor vinyl Flex Display Banner textures displaying
 * full portfolio details directly in the 3D forest world (replacing wooden cabins!).
 */
export function createFlexBannerTexture(
  zoneId: PortfolioZoneId,
  title: string,
  subtitle: string,
  accentHex: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const W = 1024;
  const H = 560;
  const [canvas, ctx] = createCanvas(W, H);

  // Subtle matte vinyl flex background gradient (deep studio slate-charcoal for razor-sharp outdoor legibility)
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#161b19');
  bg.addColorStop(0.55, '#1d2220');
  bg.addColorStop(1, '#141716');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle diagonal architectural grid texture
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 1;
  for (let gx = 40; gx < W; gx += 48) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }

  // Left vertical accent stripe & top header band
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 14, H);
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  ctx.fillRect(14, 0, W - 14, 118);
  ctx.fillStyle = accentHex;
  ctx.fillRect(14, 116, W - 14, 3);

  // Flex banner metallic corner & edge tension grommets
  const grommets: [number, number][] = [
    [32, 26],
    [W / 2, 26],
    [W - 32, 26],
    [32, H - 26],
    [W / 2, H - 26],
    [W - 32, H - 26],
  ];
  for (const [gx, gy] of grommets) {
    ctx.strokeStyle = '#9ca3af';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(gx, gy, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#0d0f0e';
    ctx.beginPath();
    ctx.arc(gx, gy, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Header Title & Subtitle
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = accentHex;
  ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(PORTFOLIO_OWNER.name.toUpperCase(), 52, 46);

  ctx.fillStyle = '#fffaf2';
  ctx.font = '800 44px "Outfit", system-ui, sans-serif';
  ctx.fillText(title, 52, 94);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#d6cec4';
  ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(subtitle, W - 52, 90);
  ctx.textAlign = 'left';

  // Section-specific rich portfolio details rendered right onto the 3D Flex!
  if (zoneId === 'about') {
    ctx.fillStyle = '#f5f1eb';
    ctx.font = '600 24px "Outfit", system-ui, sans-serif';
    ctx.fillText(PORTFOLIO_OWNER.role, 52, 162);

    ctx.fillStyle = '#d6cec4';
    ctx.font = '400 20px "Plus Jakarta Sans", system-ui, sans-serif';
    drawWrappedText(ctx, PORTFOLIO_OWNER.bio, 52, 198, 920, 28, 3);

    // 4 Stat Metric Cards
    const cardW = 216;
    PORTFOLIO_OWNER.aboutStats.forEach((st, i) => {
      const cx = 52 + i * (cardW + 18);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.beginPath();
      ctx.roundRect(cx, 282, cardW, 92, 10);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = accentHex;
      ctx.font = '800 32px "JetBrains Mono", monospace';
      ctx.fillText(st.value, cx + 18, 326);
      ctx.fillStyle = '#c8bfb5';
      ctx.font = '500 16px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(st.label, cx + 18, 356);
    });

    // Core Principles Strip
    PORTFOLIO_OWNER.aboutPrinciples.forEach((p, idx) => {
      const px = 52 + idx * 314;
      ctx.fillStyle = '#fffaf2';
      ctx.font = '700 18px "Outfit", system-ui, sans-serif';
      ctx.fillText(`0${idx + 1}. ${p.title}`, px, 416);
      ctx.fillStyle = '#a89f95';
      ctx.font = '400 15px "Plus Jakarta Sans", system-ui, sans-serif';
      drawWrappedText(ctx, p.detail, px, 442, 292, 21, 3);
    });
  } else if (zoneId === 'projects') {
    const colW = 448;
    const rowH = 166;
    PROJECT_CASE_STUDIES.slice(0, 4).forEach((proj, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const px = 52 + col * (colW + 24);
      const py = 142 + row * (rowH + 18);

      ctx.fillStyle = 'rgba(255,255,255,0.055)';
      ctx.beginPath();
      ctx.roundRect(px, py, colW, rowH, 10);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = proj.accentColor;
      ctx.font = '700 15px "JetBrains Mono", monospace';
      ctx.fillText(`${proj.index}  ·  ${proj.category.toUpperCase()}  (${proj.year})`, px + 18, py + 28);

      ctx.fillStyle = '#fffaf2';
      ctx.font = '700 22px "Outfit", system-ui, sans-serif';
      ctx.fillText(proj.title, px + 18, py + 58);

      ctx.fillStyle = '#cbd5d1';
      ctx.font = '400 15px "Plus Jakarta Sans", system-ui, sans-serif';
      drawWrappedText(ctx, proj.summary, px + 18, py + 84, colW - 36, 20, 2);

      ctx.fillStyle = '#fdba74';
      ctx.font = '700 15px "JetBrains Mono", monospace';
      ctx.fillText(`★ ${proj.impactMetric}`, px + 18, py + 132);

      ctx.fillStyle = '#9ca3af';
      ctx.font = '500 14px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(proj.stack.join(' · '), px + 18, py + 154);
    });
  } else if (zoneId === 'skills') {
    const colW = 294;
    SKILL_GROUPS.forEach((grp, idx) => {
      const gx = 52 + idx * (colW + 20);
      ctx.fillStyle = 'rgba(255,255,255,0.055)';
      ctx.beginPath();
      ctx.roundRect(gx, 146, colW, 344, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = accentHex;
      ctx.fillRect(gx, 146, colW, 6);

      ctx.fillStyle = '#fffaf2';
      ctx.font = '700 21px "Outfit", system-ui, sans-serif';
      drawWrappedText(ctx, grp.title, gx + 18, 184, colW - 36, 25, 2);

      let iy = 244;
      for (const item of grp.items) {
        ctx.fillStyle = '#fdba74';
        ctx.font = '700 16px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(`▸ ${item.name}`, gx + 18, iy);
        ctx.fillStyle = '#c8bfb5';
        ctx.font = '400 14px "Plus Jakarta Sans", system-ui, sans-serif';
        iy = drawWrappedText(ctx, item.detail, gx + 28, iy + 22, colW - 44, 19, 2) + 14;
      }
    });
  } else if (zoneId === 'experience') {
    let ey = 148;
    EXPERIENCE_MILESTONES.forEach((exp) => {
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.beginPath();
      ctx.roundRect(52, ey, 920, 108, 10);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.11)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = accentHex;
      ctx.font = '700 16px "JetBrains Mono", monospace';
      ctx.fillText(exp.period, 74, ey + 30);

      ctx.fillStyle = '#fffaf2';
      ctx.font = '700 23px "Outfit", system-ui, sans-serif';
      ctx.fillText(`${exp.role}  —  ${exp.company}`, 248, ey + 32);

      ctx.fillStyle = '#d6cec4';
      ctx.font = '400 16px "Plus Jakarta Sans", system-ui, sans-serif';
      drawWrappedText(ctx, exp.summary, 74, ey + 62, 876, 22, 2);

      ey += 120;
    });
  } else {
    // Contact Me Flex
    ctx.fillStyle = '#fffaf2';
    ctx.font = '700 34px "Outfit", system-ui, sans-serif';
    ctx.fillText("Let's Build Something Unforgettable", 52, 186);

    ctx.fillStyle = '#d6cec4';
    ctx.font = '400 22px "Plus Jakarta Sans", system-ui, sans-serif';
    drawWrappedText(ctx, PORTFOLIO_OWNER.availability, 52, 228, 900, 32, 2);

    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.beginPath();
    ctx.roundRect(52, 294, 540, 118, 12);
    ctx.fill();
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#a89f95';
    ctx.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('DIRECT EMAIL', 76, 330);
    ctx.fillStyle = '#fffaf2';
    ctx.font = '700 32px "JetBrains Mono", monospace';
    ctx.fillText(PORTFOLIO_OWNER.email, 76, 378);

    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.roundRect(616, 294, 356, 118, 12);
    ctx.fill();
    ctx.fillStyle = '#a89f95';
    ctx.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('LOCATION & STUDIO', 640, 330);
    ctx.fillStyle = '#fdba74';
    ctx.font = '600 22px "Outfit", system-ui, sans-serif';
    drawWrappedText(ctx, PORTFOLIO_OWNER.location, 640, 368, 310, 26, 2);

    ctx.fillStyle = '#b5aba0';
    ctx.font = '500 19px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Interactive contact form & one-click email copy available when you press [E].', 52, 464);
  }

  // Bottom prompt strip
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.fillRect(14, H - 52, W - 14, 52);
  ctx.fillStyle = accentHex;
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('DRIVE CLOSER & PRESS [E] TO OPEN FULL INTERACTIVE DETAILS', W / 2, H - 20);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates weathered carved cedar wooden trail signs (used for farmstead / waterfall landmarks).
 */
export function createWoodSignTexture(
  title: string,
  subtitle: string,
  accentHex: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512, 256);
  ctx.fillStyle = '#4e3320';
  ctx.fillRect(0, 0, 512, 256);
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = y % 64 === 0 ? 'rgba(255,220,180,0.06)' : 'rgba(20,10,5,0.12)';
    ctx.fillRect(0, y, 512, 30);
  }

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, 476, 220);

  ctx.fillStyle = '#fdf6ec';
  ctx.font = '700 50px "Outfit", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 108);

  ctx.fillStyle = '#e7d5be';
  ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(subtitle, 256, 174);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.needsUpdate = true;
  return tex;
}
