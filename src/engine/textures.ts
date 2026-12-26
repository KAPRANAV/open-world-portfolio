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
  stoneMap: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  crateMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  tigerFurMap: THREE.CanvasTexture;
  elephantHideMap: THREE.CanvasTexture;
  deerCoatMap: THREE.CanvasTexture;
  lionCoatMap: THREE.CanvasTexture;
  fernFrondMap: THREE.CanvasTexture;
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
    stoneMap,
    stoneBump,
    crateMap,
    contactShadowMap,
    tigerFurMap,
    elephantHideMap,
    deerCoatMap,
    lionCoatMap,
    fernFrondMap,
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

