import * as THREE from 'three';
import { PortfolioZoneId } from '../types/portfolio';
import { StaticBoxCollider, StaticCylinderCollider } from './physics';
import {
  FARM_PLOTS,
  RIVER_WATER_LEVEL,
  terrainHeightAt,
  WATERFALL_SITES,
} from './terrain';
import { createFlexBannerTexture, ForestTextureLibrary } from './textures';

/**
 * Helper to append an oriented, curved quad card (with spherical outward normals for soft foliage shading)
 * into flat BufferGeometry arrays.
 */
function appendFoliageCard(
  verts: number[],
  normals: number[],
  uvs: number[],
  indices: number[],
  cx: number,
  cy: number,
  cz: number,
  width: number,
  height: number,
  rotX: number,
  rotY: number,
  rotZ: number,
  bend: number,
  crownCenterY: number,
  pivotBottom = false,
): void {
  const base = verts.length / 3;
  const euler = new THREE.Euler(rotX, rotY, rotZ, 'YXZ');
  const q = new THREE.Quaternion().setFromEuler(euler);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  // 3x2 grid (6 verts, 4 tris) so each leaf/bough card curves gracefully instead of looking flat
  const hw = width * 0.5;
  const yStart = pivotBottom ? 0 : -height * 0.5;
  const rows = [0, 0.5, 1.0];
  const cols = [-1, 1];

  for (let r = 0; r < rows.length; r++) {
    const rt = rows[r];
    const ly = yStart + rt * height;
    // Droop / bow along Z axis
    const lz = -Math.sin(rt * Math.PI) * bend - (pivotBottom ? rt * rt * bend * 0.8 : 0);
    for (let c = 0; c < cols.length; c++) {
      const lx = cols[c] * hw;
      v.set(lx, ly, lz).applyQuaternion(q);
      const wx = cx + v.x;
      const wy = cy + v.y;
      const wz = cz + v.z;
      verts.push(wx, wy, wz);

      // Outward spherical canopy normal so lighting wraps smoothly across the entire tree crown!
      n.set(wx, (wy - crownCenterY) * 1.15 + 0.4, wz).normalize();
      normals.push(n.x, n.y, n.z);
      uvs.push(c === 0 ? 0 : 1, rt);
    }
  }

  // Two quad strips (4 triangles)
  indices.push(base + 0, base + 1, base + 2);
  indices.push(base + 1, base + 3, base + 2);
  indices.push(base + 2, base + 3, base + 4);
  indices.push(base + 3, base + 5, base + 4);
}

/**
 * Helper to merge simple cylindrical/tapered branch segments into one BufferGeometry for zero extra draw calls.
 */
function appendTaperedBranch(
  verts: number[],
  normals: number[],
  uvs: number[],
  indices: number[],
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  r0: number,
  r1: number,
  radialSegs = 7,
): void {
  const dir = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0);
  const len = dir.length();
  if (len < 0.001) return;
  dir.divideScalar(len);

  const up = Math.abs(dir.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(dir, up).normalize();
  const fwd = new THREE.Vector3().crossVectors(right, dir).normalize();

  const base = verts.length / 3;
  for (let ring = 0; ring <= 1; ring++) {
    const cx = ring === 0 ? x0 : x1;
    const cy = ring === 0 ? y0 : y1;
    const cz = ring === 0 ? z0 : z1;
    const rad = ring === 0 ? r0 : r1;
    for (let s = 0; s <= radialSegs; s++) {
      const a = (s / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const nx = right.x * ca + fwd.x * sa;
      const ny = right.y * ca + fwd.y * sa;
      const nz = right.z * ca + fwd.z * sa;
      verts.push(cx + nx * rad, cy + ny * rad, cz + nz * rad);
      normals.push(nx, ny, nz);
      uvs.push(s / radialSegs, ring * (len * 0.45));
    }
  }

  const stride = radialSegs + 1;
  for (let s = 0; s < radialSegs; s++) {
    const a = base + s;
    const b = a + 1;
    const c = base + stride + s;
    const d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
}

/**
 * Builds a realistic multi-branched broadleaf trunk (flared root base + 4 sculpted upper boughs).
 */
export function buildRealisticBroadleafTrunkGeo(): THREE.BufferGeometry {
  const verts: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Flared root collar -> main trunk
  appendTaperedBranch(verts, normals, uvs, indices, 0, -0.1, 0, 0, 0.85, 0, 0.46, 0.31, 7);
  appendTaperedBranch(verts, normals, uvs, indices, 0, 0.8, 0, 0.06, 2.75, -0.04, 0.31, 0.22, 7);

  // 4 organic forked primary limbs reaching into the leaf crown
  appendTaperedBranch(verts, normals, uvs, indices, 0.04, 2.45, -0.02, 1.32, 4.15, 0.72, 0.16, 0.07, 6);
  appendTaperedBranch(verts, normals, uvs, indices, 0.04, 2.55, -0.02, -1.28, 4.25, 0.58, 0.15, 0.065, 6);
  appendTaperedBranch(verts, normals, uvs, indices, 0.04, 2.5, -0.02, -0.35, 4.35, -1.32, 0.15, 0.065, 6);
  appendTaperedBranch(verts, normals, uvs, indices, 0.04, 2.65, -0.02, 0.52, 4.75, -0.38, 0.13, 0.055, 6);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  return g;
}

/**
 * Builds an airy, realistic broadleaf canopy composed of 24 curved, intersecting serrated-leaf cluster cards
 * (replaces the primitive dodecahedron sphere with genuine leaf silhouettes!).
 */
export function buildRealisticBroadleafCrownGeo(): THREE.BufferGeometry {
  const verts: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // 5 organic sub-crown lobes around the forked boughs
  const lobes: [number, number, number, number][] = [
    [0.0, 5.25, 0.0, 2.45],
    [1.35, 4.35, 0.78, 2.05],
    [-1.32, 4.45, 0.65, 2.05],
    [-0.38, 4.5, -1.35, 2.0],
    [0.85, 4.55, -0.95, 1.9],
  ];

  // For each lobe, place 4–5 crossed angled curved leaf-cluster cards
  let cardIdx = 0;
  for (const [lx, ly, lz, sz] of lobes) {
    const cardsInLobe = cardIdx === 0 ? 6 : 4;
    for (let k = 0; k < cardsInLobe; k++) {
      const yaw = (k / cardsInLobe) * Math.PI + cardIdx * 0.47;
      const pitch = ((k % 3) - 1) * 0.42;
      const roll = ((cardIdx + k) % 2 === 0 ? 1 : -1) * 0.28;
      const ox = lx + Math.cos(yaw * 2) * 0.25;
      const oy = ly + ((k % 2) - 0.5) * 0.35;
      const oz = lz + Math.sin(yaw * 2) * 0.25;
      appendFoliageCard(
        verts,
        normals,
        uvs,
        indices,
        ox,
        oy,
        oz,
        sz * (0.94 + (k % 2) * 0.14),
        sz * (0.92 + ((k + 1) % 2) * 0.14),
        pitch,
        yaw,
        roll,
        0.28,
        4.6,
        false,
      );
      cardIdx++;
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  return g;
}

/**
 * Builds a realistic tall pine/spruce trunk running up through the conifer whorls.
 */
export function buildRealisticConiferTrunkGeo(): THREE.BufferGeometry {
  const verts: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  appendTaperedBranch(verts, normals, uvs, indices, 0, -0.1, 0, 0, 1.8, 0, 0.34, 0.23, 7);
  appendTaperedBranch(verts, normals, uvs, indices, 0, 1.75, 0, 0, 7.8, 0, 0.23, 0.045, 7);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  return g;
}

/**
 * Builds a realistic multi-whorl conifer spruce/pine needle canopy (replaces primitive smooth cones
 * with 38 drooping, feathered pine-needle boughs radiating naturally around the trunk!).
 */
export function buildRealisticConiferCanopyGeo(): THREE.BufferGeometry {
  const verts: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // 6 vertical tiers from wide sweeping lower boughs up to a crisp tapering evergreen leader spire
  const tiers: { y: number; boughs: number; len: number; wid: number; tilt: number }[] = [
    { y: 2.35, boughs: 7, len: 2.75, wid: 2.05, tilt: 1.18 },
    { y: 3.55, boughs: 7, len: 2.42, wid: 1.85, tilt: 1.12 },
    { y: 4.75, boughs: 6, len: 2.05, wid: 1.62, tilt: 1.04 },
    { y: 5.9, boughs: 6, len: 1.65, wid: 1.38, tilt: 0.94 },
    { y: 6.95, boughs: 5, len: 1.28, wid: 1.12, tilt: 0.78 },
    { y: 7.85, boughs: 4, len: 0.92, wid: 0.85, tilt: 0.54 },
  ];

  tiers.forEach((tier, tIdx) => {
    for (let b = 0; b < tier.boughs; b++) {
      const ang = (b / tier.boughs) * Math.PI * 2 + tIdx * 0.62;
      const jitter = ((b * 7 + tIdx * 3) % 5 - 2) * 0.05;
      // Rotate card so bottom (pivot) attaches near trunk and tip flares outward & droops slightly!
      const sx = Math.sin(ang) * 0.14;
      const sz = Math.cos(ang) * 0.14;
      appendFoliageCard(
        verts,
        normals,
        uvs,
        indices,
        sx,
        tier.y + jitter * 0.8,
        sz,
        tier.wid,
        tier.len,
        tier.tilt + jitter,
        ang,
        jitter * 0.6,
        0.24,
        5.0,
        true,
      );
    }
  });

  // Top upright leader shoot (2 crossed needle fronds at the very tip)
  appendFoliageCard(verts, normals, uvs, indices, 0, 8.2, 0, 0.82, 1.45, 0.04, 0, 0, 0.04, 8.2, true);
  appendFoliageCard(verts, normals, uvs, indices, 0, 8.2, 0, 0.82, 1.45, 0.04, Math.PI * 0.5, 0, 0.04, 8.2, true);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  return g;
}

/**
 * Builds a lush 6-frond arched woodland fern clump (alpha-tested real fern fronds!).
 */
export function buildRealisticFernGeo(): THREE.BufferGeometry {
  const verts: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + (i % 2) * 0.25;
    appendFoliageCard(
      verts,
      normals,
      uvs,
      indices,
      0,
      0.02,
      0,
      0.66,
      1.15,
      1.05 + (i % 2) * 0.18,
      ang,
      0,
      0.26,
      0.4,
      true,
    );
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  return g;
}

/**
 * Builds a realistic outdoor Portfolio Flex Billboard Display (steel truss frame, stone pedestals,
 * gooseneck warm floodlights, tensioned vinyl flex displaying full real portfolio details in 3D!).
 */
export function buildPortfolioFlexDisplay(params: {
  zoneId: PortfolioZoneId;
  x: number;
  z: number;
  rotY: number;
  title: string;
  subtitle: string;
  accentHex: string;
  accentNum: number;
  includeHelipad: boolean;
  stoneMat: THREE.Material;
  darkTimberMat: THREE.Material;
  lanternMat: THREE.Material;
  helipadMat: THREE.Material;
  ringGeo: THREE.BufferGeometry;
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  track: <T extends { dispose: () => void }>(item: T) => T;
  coreGroup: THREE.Group;
  boxColliders: StaticBoxCollider[];
  cylinderColliders: StaticCylinderCollider[];
}): {
  ringMesh: THREE.Mesh;
  lanternMesh: THREE.Mesh;
  baseY: number;
  flexFrontMat: THREE.MeshStandardMaterial;
} {
  const {
    zoneId,
    x,
    z,
    rotY,
    title,
    subtitle,
    accentHex,
    accentNum,
    includeHelipad,
    stoneMat,
    darkTimberMat,
    lanternMat,
    helipadMat,
    ringGeo,
    maxAnisotropy,
    isSoftwareGl,
    track,
    coreGroup,
    cylinderColliders,
  } = params;

  const baseH = terrainHeightAt(x, z);
  const flexGroup = new THREE.Group();
  flexGroup.position.set(x, baseH, z);
  flexGroup.rotation.y = rotY;

  const steelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x262c30,
      roughness: 0.42,
      metalness: 0.72,
    }),
  );
  const accentMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: accentNum,
      roughness: 0.38,
      metalness: 0.45,
    }),
  );

  const boardW = 9.2;
  const boardH = 5.05;
  const boardCenterY = 4.25;

  // 1) Twin River-Stone & Timber Base Plinths
  const plinthGeo = track(new THREE.BoxGeometry(1.55, 0.95, 1.55));
  for (const sx of [-3.35, 3.35]) {
    const plinth = new THREE.Mesh(plinthGeo, stoneMat);
    plinth.position.set(sx, 0.42, 0);
    plinth.castShadow = !isSoftwareGl;
    plinth.receiveShadow = true;
    flexGroup.add(plinth);
  }

  // Ground stone viewing deck strip along base
  const deckStrip = new THREE.Mesh(track(new THREE.BoxGeometry(9.6, 0.24, 2.2)), stoneMat);
  deckStrip.position.set(0, 0.08, 0.35);
  deckStrip.receiveShadow = true;
  flexGroup.add(deckStrip);

  // 2) Twin Heavy Steel I-Beam Columns & Rear A-Frame Strut Bracing
  const colGeo = track(new THREE.CylinderGeometry(0.22, 0.26, 6.8, 10));
  const rearStrutGeo = track(new THREE.CylinderGeometry(0.11, 0.13, 5.2, 8));
  for (const sx of [-3.35, 3.35]) {
    const col = new THREE.Mesh(colGeo, steelMat);
    col.position.set(sx, 3.65, -0.22);
    col.castShadow = !isSoftwareGl;
    flexGroup.add(col);

    const strut = new THREE.Mesh(rearStrutGeo, steelMat);
    strut.position.set(sx, 2.4, -1.45);
    strut.rotation.x = 0.48;
    flexGroup.add(strut);
  }

  // Horizontal steel truss beams behind the flex hoarding
  const crossBeamGeo = track(new THREE.BoxGeometry(boardW + 0.5, 0.22, 0.22));
  for (const by of [boardCenterY - boardH * 0.46, boardCenterY, boardCenterY + boardH * 0.46]) {
    const beam = new THREE.Mesh(crossBeamGeo, steelMat);
    beam.position.set(0, by, -0.22);
    flexGroup.add(beam);
  }

  // Outer perimeter architectural frame + top accent cornice bar
  const frameBacking = new THREE.Mesh(
    track(new THREE.BoxGeometry(boardW + 0.36, boardH + 0.36, 0.26)),
    steelMat,
  );
  frameBacking.position.set(0, boardCenterY, 0);
  frameBacking.castShadow = !isSoftwareGl;
  frameBacking.receiveShadow = true;
  flexGroup.add(frameBacking);

  const topCrown = new THREE.Mesh(
    track(new THREE.BoxGeometry(boardW + 0.52, 0.22, 0.42)),
    accentMetalMat,
  );
  topCrown.position.set(0, boardCenterY + boardH * 0.5 + 0.24, 0.04);
  flexGroup.add(topCrown);

  // 3) High-Res 1024x560 Tensioned Vinyl Flex Banner Face (Front + Soft Night Self-Illumination!)
  const flexTex = track(createFlexBannerTexture(zoneId, title, subtitle, accentHex, maxAnisotropy));
  const flexFrontMat = track(
    new THREE.MeshStandardMaterial({
      map: flexTex,
      emissiveMap: flexTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.22,
      roughness: 0.55,
      metalness: 0.04,
    }),
  );
  const flexFace = new THREE.Mesh(track(new THREE.PlaneGeometry(boardW, boardH)), flexFrontMat);
  flexFace.position.set(0, boardCenterY, 0.145);
  flexGroup.add(flexFace);

  // Back weather-protective cedar slat panel so driving behind the flex still looks clean & realistic
  const backClad = new THREE.Mesh(track(new THREE.PlaneGeometry(boardW - 0.1, boardH - 0.1)), darkTimberMat);
  backClad.position.set(0, boardCenterY, -0.145);
  backClad.rotation.y = Math.PI;
  flexGroup.add(backClad);

  // 4) Three Overhead Gooseneck Floodlight Arms & Glowing Lamp Heads
  const armGeo = track(new THREE.CylinderGeometry(0.045, 0.055, 1.35, 6)).rotateX(Math.PI / 2);
  const hoodGeo = track(new THREE.BoxGeometry(0.46, 0.18, 0.32));
  const bulbGeo = track(new THREE.PlaneGeometry(0.38, 0.22)).rotateX(Math.PI / 2);

  for (const lx of [-3.1, 0, 3.1]) {
    const arm = new THREE.Mesh(armGeo, steelMat);
    arm.position.set(lx, boardCenterY + boardH * 0.5 + 0.22, 0.72);
    flexGroup.add(arm);

    const hood = new THREE.Mesh(hoodGeo, steelMat);
    hood.position.set(lx, boardCenterY + boardH * 0.5 + 0.16, 1.34);
    hood.rotation.x = 0.28;
    flexGroup.add(hood);

    const bulb = new THREE.Mesh(bulbGeo, lanternMat);
    bulb.position.set(lx, boardCenterY + boardH * 0.5 + 0.06, 1.34);
    flexGroup.add(bulb);
  }

  coreGroup.add(flexGroup);

  // Register compact cylinder colliders along the actual rotated billboard span (no oversized AABB corners)
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  for (const offset of [-3.0, 0, 3.0]) {
    cylinderColliders.push({
      x: x + offset * cosR,
      z: z - offset * sinR,
      radius: 0.72,
      height: 7.2,
    });
  }

  // Glowing discovery ring placed cleanly in the viewing bay in front of the Flex Board
  const frontDirX = Math.sin(rotY);
  const frontDirZ = Math.cos(rotY);
  const padX = x + frontDirX * 7.4;
  const padZ = z + frontDirZ * 7.4;
  const padY = terrainHeightAt(padX, padZ);

  const ringMesh = new THREE.Mesh(
    ringGeo,
    track(
      new THREE.MeshBasicMaterial({
        color: accentNum,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      }),
    ),
  );
  ringMesh.position.set(padX, padY + 0.1, padZ);
  coreGroup.add(ringMesh);

  const lanternBeacon = new THREE.Mesh(
    track(new THREE.OctahedronGeometry(0.38, 0)),
    track(
      new THREE.MeshStandardMaterial({
        color: accentNum,
        emissive: accentNum,
        emissiveIntensity: 0.75,
        roughness: 0.25,
      }),
    ),
  );
  lanternBeacon.position.set(padX, padY + 2.0, padZ);
  coreGroup.add(lanternBeacon);

  if (includeHelipad) {
    const hx = x + frontDirZ * 10.5;
    const hz = z - frontDirX * 10.5;
    const hy = terrainHeightAt(hx, hz);
    const padMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(4.6, 4.9, 0.26, 24)), helipadMat);
    padMesh.position.set(hx, hy + 0.08, hz);
    padMesh.receiveShadow = true;
    coreGroup.add(padMesh);
  }

  return {
    ringMesh,
    lanternMesh: lanternBeacon,
    baseY: padY + 2.0,
    flexFrontMat,
  };
}

/**
 * Creates a soft multi-lobed vapor mist texture for realistic waterfall mist plumes.
 */
function createWaterfallMistTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const puffs: [number, number, number, number][] = [
    [64, 64, 56, 0.42],
    [46, 58, 38, 0.3],
    [82, 60, 36, 0.28],
    [62, 46, 34, 0.26],
    [60, 78, 38, 0.24],
    [52, 66, 26, 0.22],
    [76, 70, 24, 0.2],
  ];
  for (const [cx, cy, r, a] of puffs) {
    const grad = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
    grad.addColorStop(0, `rgba(242, 250, 255, ${a})`);
    grad.addColorStop(0.52, `rgba(224, 242, 252, ${a * 0.55})`);
    grad.addColorStop(1, 'rgba(210, 236, 250, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds realistic mountain waterfalls with stratified wet-basalt cliffs, mossy ledges,
 * upper feeder streams, multi-layer fBM GLSL cascading curtains, churning plunge pools,
 * billowing volumetric mist sprites, arcing water spray droplets, and daylight mist rainbows!
 */
export function buildWaterfallSystem(params: {
  stoneMat: THREE.Material;
  isSoftwareGl: boolean;
  track: <T extends { dispose: () => void }>(item: T) => T;
  cylinderColliders: StaticCylinderCollider[];
}): {
  group: THREE.Group;
  update: (dt: number, elapsed: number, nightFactor: number) => void;
} {
  const { stoneMat, isSoftwareGl, track, cylinderColliders } = params;
  const group = new THREE.Group();

  const wfUniforms = {
    uTime: { value: 0 },
    uNightFactor: { value: 0 },
  };

  // Shared GLSL procedural 2D value-noise & 3-octave fBM helper for photorealistic water turbulence
  const noiseChunk = `
    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }
    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }
    float fbm(vec2 p) {
      float v = 0.0;
      float amp = 0.52;
      for (int i = 0; i < 3; i++) {
        v += amp * vnoise(p);
        p = p * 2.07 + vec2(13.1, 7.7);
        amp *= 0.48;
      }
      return v;
    }
  `;

  // Photorealistic Primary Waterfall Cascade Curtain Shader (fBM braided streams + gravity acceleration + sun glints)
  const makeCurtainMat = (speedMult: number, opacityBoost: number, phaseOffset: number) =>
    track(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: wfUniforms.uTime,
          uNightFactor: wfUniforms.uNightFactor,
          uSpeed: { value: speedMult },
          uOpacity: { value: opacityBoost },
          uPhase: { value: phaseOffset },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: `
          uniform float uTime;
          uniform float uSpeed;
          uniform float uPhase;
          varying vec2 vUv;
          varying float vViewDot;
          void main() {
            vUv = uv;
            vec3 p = position;
            // Subtle rushing sheet undulation stronger toward bottom impact
            float drop = 1.0 - uv.y;
            float wave = sin(uv.y * 14.0 + uTime * (6.2 * uSpeed) + uv.x * 9.0 + uPhase) * 0.09
                       + cos(uv.y * 22.0 + uTime * (9.5 * uSpeed) - uv.x * 16.0) * 0.045;
            p.z += wave * (0.35 + drop * 0.85);
            vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
            vec3 nrm = normalize(normalMatrix * normal);
            vViewDot = abs(dot(nrm, normalize(-mvPos.xyz)));
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uNightFactor;
          uniform float uSpeed;
          uniform float uOpacity;
          uniform float uPhase;
          varying vec2 vUv;
          varying float vViewDot;
          ${noiseChunk}
          void main() {
            float drop = 1.0 - vUv.y; // 0 at top crest, 1 at plunge base
            // Gravity stretches water streaks vertically as they accelerate downward
            float stretchY = mix(2.2, 4.6, drop);
            float tFlow = uTime * 2.45 * uSpeed;

            // Channel braiding across cliff crevices
            float channelMask = 0.72 + 0.28 * sin(vUv.x * 18.8 + uPhase * 2.0);

            // Fast frothy surface veil + slower deeper translucent turquoise body
            vec2 uvFast = vec2(vUv.x * 7.8 + sin(vUv.y * 5.0 + uPhase) * 0.22, vUv.y * stretchY + tFlow * 1.32);
            vec2 uvDeep = vec2(vUv.x * 4.4 - uPhase * 0.3, vUv.y * (stretchY * 0.72) + tFlow * 0.88);

            float nFast = fbm(uvFast);
            float nDeep = fbm(uvDeep + vec2(nFast * 0.55, 0.0));
            float fineSpray = vnoise(vec2(vUv.x * 22.0, vUv.y * 10.0 + tFlow * 2.1));

            // Vertical aerated foam ribbons
            float ribbons = smoothstep(0.32, 0.82, nFast * 0.62 + nDeep * 0.38) * channelMask;
            float sparkle = smoothstep(0.68, 0.94, fineSpray * nFast) * (1.0 - uNightFactor * 0.65);

            // Top crest whitewater curl, mid-cliff rock bounce rebound, and turbulent bottom plunge boil
            float topLip = smoothstep(0.86, 0.99, vUv.y) * (0.65 + 0.35 * nFast);
            float midBounce = exp(-pow((vUv.y - 0.36) * 8.5, 2.0)) * smoothstep(0.22, 0.76, nDeep) * 0.58;
            float bottomBoil = smoothstep(0.24, 0.0, vUv.y) * (0.7 + 0.3 * fineSpray);

            // Natural feathered rocky edges (ragged water edge instead of a sharp rectangle!)
            float edgeNoise = (nDeep - 0.5) * 0.14;
            float edgeFade = smoothstep(0.02, 0.17, vUv.x + edgeNoise) * smoothstep(0.98, 0.83, vUv.x + edgeNoise);
            float topFade = smoothstep(1.0, 0.96, vUv.y);
            float botFade = smoothstep(0.0, 0.06, vUv.y);

            vec3 deepWater = mix(vec3(0.08, 0.38, 0.48), vec3(0.03, 0.12, 0.19), uNightFactor);
            vec3 midTeal = mix(vec3(0.24, 0.64, 0.72), vec3(0.10, 0.24, 0.34), uNightFactor);
            vec3 aeratedFoam = mix(vec3(0.92, 0.97, 1.0), vec3(0.48, 0.60, 0.72), uNightFactor);
            vec3 sunGlint = mix(vec3(1.0, 0.98, 0.92), vec3(0.65, 0.78, 0.95), uNightFactor);

            float foamAmt = clamp(ribbons * 0.78 + topLip * 0.68 + midBounce + bottomBoil * 0.92, 0.0, 1.0);
            vec3 waterBody = mix(deepWater, midTeal, clamp(nDeep * 1.15 + (1.0 - vViewDot) * 0.35, 0.0, 1.0));
            vec3 col = mix(waterBody, aeratedFoam, foamAmt);
            col += sunGlint * sparkle * 0.45;

            // Subtle misty halo on glancing view angles
            float fresnelMist = pow(1.0 - clamp(vViewDot, 0.0, 1.0), 2.0) * 0.18;
            col = mix(col, aeratedFoam, fresnelMist);

            float alpha = edgeFade * topFade * (0.35 + botFade * 0.65) * (0.44 + foamAmt * 0.52) * uOpacity;
            if (alpha < 0.02) discard;
            gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
          }
        `,
      }),
    );

  const mainCurtainMat = makeCurtainMat(1.0, 0.96, 0.0);
  const innerVeilMat = makeCurtainMat(1.22, 0.74, 1.85);
  const sideTrickleMat = makeCurtainMat(0.86, 0.78, 3.4);

  // Churning Plunge Pool Shader with organic polar fBM boil & radiating water ripples
  const poolMat = track(
    new THREE.ShaderMaterial({
      uniforms: wfUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uNightFactor;
        varying vec2 vUv;
        ${noiseChunk}
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          // Slightly elliptical plunge impact basin elongated forward from the cliff
          vec2 ep = vec2(p.x * 1.05, (p.y + 0.18) * 1.18);
          float r = length(ep);
          float outerR = length(p);
          if (outerR > 1.0) discard;

          float ang = atan(ep.y, ep.x);
          float nBoil = fbm(vec2(ang * 2.4, r * 6.5 - uTime * 1.85));
          float nChurn = fbm(p * 6.5 + vec2(0.0, -uTime * 1.4));

          // Dense churning whitewater crater right where the cascade strikes
          float impactCrater = smoothstep(0.56, 0.06, r + (nBoil - 0.5) * 0.22);
          // Outward radiating frothy surge rings
          float rippleWave = sin(r * 22.0 - uTime * 4.6 + nChurn * 3.2) * 0.5 + 0.5;
          float outerRipples = smoothstep(0.62, 0.94, rippleWave) * (1.0 - outerR) * 0.65;

          float foam = clamp(impactCrater * (0.72 + 0.42 * nBoil) + outerRipples * nChurn, 0.0, 1.0);

          vec3 deepPool = mix(vec3(0.06, 0.34, 0.44), vec3(0.03, 0.11, 0.17), uNightFactor);
          vec3 shallowTeal = mix(vec3(0.16, 0.56, 0.64), vec3(0.07, 0.20, 0.28), uNightFactor);
          vec3 foamCol = mix(vec3(0.93, 0.98, 1.0), vec3(0.46, 0.58, 0.68), uNightFactor);

          vec3 waterCol = mix(deepPool, shallowTeal, smoothstep(0.2, 0.9, outerR) * 0.7 + nChurn * 0.3);
          vec3 col = mix(waterCol, foamCol, foam);

          float edgeAlpha = smoothstep(1.0, 0.64, outerR + (nChurn - 0.5) * 0.16);
          gl_FragColor = vec4(col, clamp(edgeAlpha * (0.76 + foam * 0.22), 0.0, 0.96));
        }
      `,
    }),
  );

  // Subtle sunlit waterfall rainbow mist shimmer shader
  const rainbowMat = track(
    new THREE.ShaderMaterial({
      uniforms: wfUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uNightFactor;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          p.y += 0.25;
          float r = length(p);
          // Delicate thin prism band across the lower sunlit mist
          float band = smoothstep(0.56, 0.72, r) * smoothstep(0.92, 0.75, r);
          float archFade = smoothstep(-0.05, 0.35, p.y) * smoothstep(0.95, 0.25, abs(p.x));
          float t = clamp((r - 0.58) / 0.30, 0.0, 1.0);
          vec3 spectral = 0.5 + 0.5 * cos(6.28318 * (t * 0.75 + vec3(0.0, 0.33, 0.67)));
          float shimmer = 0.75 + 0.25 * sin(uTime * 1.4 + p.x * 5.0);
          float alpha = band * archFade * shimmer * (1.0 - uNightFactor) * 0.16;
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(spectral, alpha);
        }
      `,
    }),
  );

  // Wet Dark Basalt (glossy near spray) & Mossy Overhang Cliff Materials
  const wetBasaltMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2e353b,
      roughness: 0.24,
      metalness: 0.14,
      flatShading: true,
    }),
  );
  const mossyCliffMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b5936,
      roughness: 0.82,
      metalness: 0.02,
      flatShading: true,
    }),
  );

  // Stratified natural volcanic cliff crag geometry (horizontally layered ledges!)
  const cliffRockGeo = track(new THREE.IcosahedronGeometry(1.0, 2));
  {
    const pos = cliffRockGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      // Horizontal cliff strata shelves + angular basalt fracturing
      const strata = Math.sin(y * 7.5) * 0.09 + Math.cos(x * 4.2 + z * 3.8) * 0.11;
      const crag = 1.0 + strata;
      pos.setXYZ(i, x * crag, y * (0.94 + Math.sin(x * 3.1) * 0.06), z * crag);
    }
    cliffRockGeo.computeVertexNormals();
  }

  // Soft vapor mist sprite material & flying water spray droplet material
  const mistTex = track(createWaterfallMistTexture());
  const sprayGeo = track(new THREE.SphereGeometry(0.11, 5, 5));
  const sprayMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xeef9ff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    }),
  );

  interface MistPlume {
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    ox: number;
    oy: number;
    oz: number;
    vx: number;
    vy: number;
    vz: number;
    age: number;
    life: number;
    baseScale: number;
    maxOpacity: number;
  }
  interface SprayDroplet {
    wfGroup: THREE.Group;
    inst: THREE.InstancedMesh;
    idx: number;
    ox: number;
    oz: number;
    vx: number;
    vy: number;
    vz: number;
    age: number;
    life: number;
    scale: number;
  }

  const mistPlumes: MistPlume[] = [];
  const sprayInsts: THREE.InstancedMesh[] = [];
  const sprayDroplets: SprayDroplet[] = [];
  const sprayDummy = new THREE.Object3D();

  // Helper: build parabolic waterfall curtain with rounded top crest lip
  const buildCascadeSheetGeo = (
    width: number,
    height: number,
    outwardArc: number,
    midBump: number,
    segX = 18,
    segY = 24,
  ) => {
    const geo = track(new THREE.PlaneGeometry(width, height, segX, segY));
    const sPos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sPos.count; i++) {
      const sx = sPos.getX(i);
      const sy = sPos.getY(i);
      const t = (sy + height * 0.5) / height; // 0 at plunge base, 1 at top crest
      const drop = 1.0 - t;
      // Smooth upper crest roll-over + parabolic free-fall arc + mid-ledge outward splash deflection
      const lipCurve = t > 0.88 ? -Math.pow((t - 0.88) / 0.12, 2) * 1.15 : 0;
      const freeFallZ = Math.sqrt(Math.max(0, drop)) * outwardArc;
      const rockBounce = Math.exp(-Math.pow((t - 0.36) * 7.0, 2)) * midBump;
      const organicWidthCurve = Math.cos((sx / (width * 0.5)) * 1.1) * 0.25;
      sPos.setZ(i, freeFallZ + lipCurve + rockBounce + organicWidthCurve);
    }
    geo.computeVertexNormals();
    return geo;
  };

  for (const wf of WATERFALL_SITES) {
    const wfGroup = new THREE.Group();
    wfGroup.position.set(wf.x, RIVER_WATER_LEVEL, wf.z);
    wfGroup.rotation.y = wf.facingY;

    // 1) Multi-Tiered Stratified Wet Basalt Cliff Gorge & Mossy Overhangs
    const cliffSpecs: [number, number, number, number, number, number, 'wet' | 'dry' | 'moss'][] = [
      // Dark wet basalt back cliff directly behind the waterfall
      [0, wf.height * 0.46, -3.5, wf.width * 0.78, wf.height * 0.62, 3.6, 'wet'],
      [-wf.width * 0.34, wf.height * 0.52, -2.5, wf.width * 0.42, wf.height * 0.56, 2.8, 'wet'],
      [wf.width * 0.34, wf.height * 0.5, -2.4, wf.width * 0.42, wf.height * 0.55, 2.8, 'wet'],
      // Upper cliff gorge walls flanking the cascade
      [-wf.width * 0.62, wf.height * 0.45, -1.6, 3.8, wf.height * 0.6, 3.8, 'dry'],
      [wf.width * 0.62, wf.height * 0.47, -1.5, 4.0, wf.height * 0.62, 3.9, 'dry'],
      [-wf.width * 0.8, wf.height * 0.25, 1.3, 3.3, wf.height * 0.35, 3.2, 'dry'],
      [wf.width * 0.8, wf.height * 0.23, 1.5, 3.4, wf.height * 0.33, 3.1, 'dry'],
      // Moss-draped upper ledges crowning the cliff top
      [-wf.width * 0.58, wf.height * 0.96, -2.0, 3.4, 1.5, 3.0, 'moss'],
      [wf.width * 0.58, wf.height * 0.98, -1.9, 3.5, 1.55, 3.1, 'moss'],
      [0, wf.height * 0.98, -4.4, wf.width * 0.74, 1.4, 2.8, 'moss'],
      // Mid-cliff wet splash shelf that splits & aerates the falling water
      [-wf.width * 0.14, wf.height * 0.36, -0.35, wf.width * 0.3, 1.15, 1.55, 'wet'],
      [wf.width * 0.22, wf.height * 0.56, -0.55, wf.width * 0.24, 0.95, 1.35, 'wet'],
      // Wet shoreline boulders framing the emerald plunge basin
      [-wf.width * 0.66, 0.65, 3.6, 2.1, 1.35, 1.9, 'wet'],
      [wf.width * 0.68, 0.58, 3.9, 2.25, 1.25, 2.0, 'wet'],
      [-wf.width * 0.44, 0.35, 5.2, 1.4, 0.85, 1.35, 'moss'],
      [wf.width * 0.48, 0.32, 5.4, 1.5, 0.78, 1.4, 'wet'],
    ];

    for (const [rx, ry, rz, sx, sy, sz, kind] of cliffSpecs) {
      const mat = kind === 'wet' ? wetBasaltMat : kind === 'moss' ? mossyCliffMat : stoneMat;
      const rock = new THREE.Mesh(cliffRockGeo, mat);
      rock.position.set(rx, ry, rz);
      rock.scale.set(sx, sy, sz);
      rock.rotation.set(rx * 0.07, ry * 0.09, rz * 0.06);
      rock.castShadow = !isSoftwareGl;
      rock.receiveShadow = true;
      wfGroup.add(rock);
    }

    // 2) Upper Cliff Feeder Stream pouring smoothly over the lip
    const feederGeo = track(new THREE.PlaneGeometry(wf.width * 0.92, 4.2, 10, 6)).rotateX(-Math.PI / 2);
    const feederMesh = new THREE.Mesh(feederGeo, mainCurtainMat);
    feederMesh.position.set(0, wf.height - 0.18, -3.1);
    wfGroup.add(feederMesh);

    // 3) Multi-Layer Volumetric Cascading Curtains (Main Fall + Inner Frothy Veil + Side Trickles)
    const mainSheetGeo = buildCascadeSheetGeo(wf.width, wf.height, 2.45, 0.42, 18, 24);
    const mainSheet = new THREE.Mesh(mainSheetGeo, mainCurtainMat);
    mainSheet.position.set(0, wf.height * 0.5 - 0.15, -1.05);
    wfGroup.add(mainSheet);

    const innerVeilGeo = buildCascadeSheetGeo(wf.width * 0.82, wf.height * 0.98, 2.85, 0.62, 14, 20);
    const innerVeil = new THREE.Mesh(innerVeilGeo, innerVeilMat);
    innerVeil.position.set(0.15, wf.height * 0.49 - 0.15, -0.78);
    wfGroup.add(innerVeil);

    // Natural side-channel trickles spilling off flanking rocks
    const sideGeo = buildCascadeSheetGeo(wf.width * 0.24, wf.height * 0.86, 1.75, 0.25, 8, 14);
    const leftTrickle = new THREE.Mesh(sideGeo, sideTrickleMat);
    leftTrickle.position.set(-wf.width * 0.46, wf.height * 0.43 - 0.1, -0.55);
    leftTrickle.rotation.y = 0.22;
    const rightTrickle = new THREE.Mesh(sideGeo, sideTrickleMat);
    rightTrickle.position.set(wf.width * 0.47, wf.height * 0.42 - 0.1, -0.5);
    rightTrickle.rotation.y = -0.22;
    wfGroup.add(leftTrickle, rightTrickle);

    // 4) Churning Emerald Plunge Pool + Subtle Daylight Rainbow Mist Arc
    const poolDisk = new THREE.Mesh(
      track(new THREE.PlaneGeometry(wf.poolRadius * 2.35, wf.poolRadius * 2.35)).rotateX(-Math.PI / 2),
      poolMat,
    );
    poolDisk.position.set(0, 0.09, 2.15);
    wfGroup.add(poolDisk);

    const rainbowPlane = new THREE.Mesh(
      track(new THREE.PlaneGeometry(wf.width * 1.35, wf.height * 0.62)),
      rainbowMat,
    );
    rainbowPlane.position.set(0.6, wf.height * 0.24, 3.1);
    rainbowPlane.rotation.y = 0.18;
    wfGroup.add(rainbowPlane);

    // 5) Billowing Translucent Vapor Mist Sprites rising from impact boil
    const mistCount = isSoftwareGl ? 10 : 18;
    for (let m = 0; m < mistCount; m++) {
      const sMat = track(
        new THREE.SpriteMaterial({
          map: mistTex,
          color: 0xf0f9ff,
          transparent: true,
          opacity: 0.25,
          depthWrite: false,
        }),
      );
      const sprite = new THREE.Sprite(sMat);
      const frac = m / (mistCount - 1) - 0.5;
      const localX = frac * wf.width * 1.15;
      const localZ = 1.45 + (m % 4) * 0.55;
      wfGroup.add(sprite);

      mistPlumes.push({
        sprite,
        mat: sMat,
        ox: localX,
        oy: 0.45 + (m % 3) * 0.25,
        oz: localZ,
        vx: frac * 1.15 + ((m % 3) - 1) * 0.28,
        vy: 1.55 + (m % 4) * 0.35,
        vz: 1.35 + (m % 3) * 0.48,
        age: (m / mistCount) * 3.2,
        life: 2.8 + (m % 3) * 0.55,
        baseScale: 2.8 + (m % 4) * 1.15,
        maxOpacity: 0.32 + (m % 3) * 0.06,
      });
    }

    // 6) Fast Arcing White-Water Spray Droplets leaping out of the plunge impact!
    const dropCount = isSoftwareGl ? 24 : 44;
    const dropInst = track(new THREE.InstancedMesh(sprayGeo, sprayMat, dropCount));
    dropInst.frustumCulled = false;
    wfGroup.add(dropInst);
    sprayInsts.push(dropInst);

    for (let d = 0; d < dropCount; d++) {
      const spread = ((d * 37) % 100) / 100 - 0.5;
      const speedSeed = ((d * 53) % 100) / 100;
      sprayDroplets.push({
        wfGroup,
        inst: dropInst,
        idx: d,
        ox: spread * wf.width * 0.92,
        oz: 1.4 + speedSeed * 0.75,
        vx: spread * 2.4 + (speedSeed - 0.5) * 1.2,
        vy: 2.8 + speedSeed * 3.4,
        vz: 1.6 + speedSeed * 2.4,
        age: (d / dropCount) * 1.15,
        life: 0.85 + speedSeed * 0.45,
        scale: 0.65 + speedSeed * 0.85,
      });
    }

    group.add(wfGroup);

    // Register cliff collider behind the waterfall so the car cannot drive inside the rock face
    const backX = wf.x - Math.sin(wf.facingY) * 4.4;
    const backZ = wf.z - Math.cos(wf.facingY) * 4.4;
    cylinderColliders.push({ x: backX, z: backZ, radius: wf.width * 0.68, height: wf.height });
  }

  return {
    group,
    update: (dt: number, elapsed: number, nightFactor: number) => {
      wfUniforms.uTime.value = elapsed;
      wfUniforms.uNightFactor.value = nightFactor;

      const mistTint = 1.0 - nightFactor * 0.45;
      for (let i = 0; i < mistPlumes.length; i++) {
        const p = mistPlumes[i];
        p.age += dt;
        if (p.age >= p.life) p.age -= p.life;
        const t = p.age / p.life;
        const easeOut = 1.0 - (1.0 - t) * (1.0 - t);

        p.sprite.position.set(
          p.ox + p.vx * easeOut * 1.6 + Math.sin(elapsed * 0.9 + i) * 0.35,
          p.oy + p.vy * easeOut * 1.9,
          p.oz + p.vz * easeOut * 1.9,
        );
        const sc = p.baseScale * (0.65 + easeOut * 1.45);
        p.sprite.scale.set(sc * 1.25, sc * 0.92, 1);
        // Smooth bell-curve fade in & out (zero hard popping!)
        const fade = Math.sin(t * Math.PI);
        p.mat.opacity = fade * fade * p.maxOpacity * (0.65 + 0.35 * mistTint);
        p.mat.color.setRGB(0.92 * mistTint, 0.97 * mistTint, 1.0 * (0.72 + 0.28 * mistTint));
      }

      // Parabolic gravity bounce for flying water spray droplets
      sprayMat.opacity = 0.78 * (0.55 + 0.45 * mistTint);
      for (let i = 0; i < sprayDroplets.length; i++) {
        const s = sprayDroplets[i];
        s.age += dt;
        if (s.age >= s.life) s.age -= s.life;
        const t = s.age;
        const y = Math.max(0.05, 0.25 + s.vy * t - 4.9 * t * t);
        const lifeNorm = t / s.life;
        const sc = s.scale * Math.sin(lifeNorm * Math.PI);

        sprayDummy.position.set(s.ox + s.vx * t, y, s.oz + s.vz * t);
        sprayDummy.scale.setScalar(Math.max(0.001, sc));
        sprayDummy.updateMatrix();
        s.inst.setMatrixAt(s.idx, sprayDummy.matrix);
      }
      for (let k = 0; k < sprayInsts.length; k++) {
        sprayInsts[k].instanceMatrix.needsUpdate = true;
      }
    },
  };
}

/**
 * Builds picturesque Valley Agriculture & Farming Areas:
 * - 4 plowed fertile farmland plots (Golden Wheat, Sweet Corn, Sunflowers, Organic Pumpkin/Veg Patch)
 * - Split-rail wooden fences, rolled straw hay bales
 * - Red Timber Farm Barn + Grain Silo + Animated Spinning Windmill + Vintage Red Farm Tractor!
 */
export function buildAgricultureSystem(params: {
  textures: ForestTextureLibrary;
  stoneMat: THREE.Material;
  darkTimberMat: THREE.Material;
  shingleMat: THREE.Material;
  cabinWindowMat: THREE.Material;
  isSoftwareGl: boolean;
  track: <T extends { dispose: () => void }>(item: T) => T;
  boxColliders: StaticBoxCollider[];
  cylinderColliders: StaticCylinderCollider[];
}): {
  group: THREE.Group;
  update: (dt: number, elapsed: number) => void;
} {
  const {
    textures,
    stoneMat,
    darkTimberMat,
    shingleMat,
    cabinWindowMat,
    isSoftwareGl,
    track,
    boxColliders,
    cylinderColliders,
  } = params;

  const group = new THREE.Group();
  const cropWindUniforms = { uTime: { value: 0 } };

  // Plowed soil bed material
  const soilBedMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.plowedSoilMap,
      bumpMap: textures.plowedSoilBump,
      bumpScale: 0.18,
      roughness: 0.94,
      metalness: 0.0,
    }),
  );

  // Shared wind-swaying crop helper shader
  const attachCropSway = (mat: THREE.MeshStandardMaterial, swayAmp: number) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = cropWindUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           #ifdef USE_INSTANCING
             vec3 wPos = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
           #else
             vec3 wPos = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
           #endif
           float hMask = clamp(position.y, 0.0, 2.0) * 0.5;
           float wave = sin(wPos.x * 0.22 + wPos.z * 0.16 + uTime * 2.1) * ${swayAmp.toFixed(3)};
           transformed.x += wave * hMask;
           transformed.z += wave * 0.45 * hMask;`,
        );
    };
  };

  // Crop materials
  const wheatMat = track(new THREE.MeshStandardMaterial({ color: 0xe6b84c, roughness: 0.85 }));
  attachCropSway(wheatMat, 0.16);
  const cornStalkMat = track(new THREE.MeshStandardMaterial({ color: 0x4f8a36, roughness: 0.82 }));
  attachCropSway(cornStalkMat, 0.12);
  const sunflowerHeadMat = track(new THREE.MeshStandardMaterial({ color: 0xf7b924, roughness: 0.72 }));
  attachCropSway(sunflowerHeadMat, 0.11);
  const pumpkinMat = track(new THREE.MeshStandardMaterial({ color: 0xdf6b1d, roughness: 0.76 }));
  const cabbageMat = track(new THREE.MeshStandardMaterial({ color: 0x5c9b46, roughness: 0.84 }));
  const hayMat = track(new THREE.MeshStandardMaterial({ color: 0xd9b15f, roughness: 0.92 }));
  const barnRedMat = track(new THREE.MeshStandardMaterial({ color: 0x8f2c22, roughness: 0.82 }));
  const barnTrimMat = track(new THREE.MeshStandardMaterial({ color: 0xf2ece1, roughness: 0.78 }));
  const siloMetalMat = track(new THREE.MeshStandardMaterial({ color: 0xb7c0c4, roughness: 0.36, metalness: 0.65 }));
  const tractorRedMat = track(new THREE.MeshStandardMaterial({ color: 0xc22b22, roughness: 0.35, metalness: 0.35 }));
  const tireMat = track(new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.9 }));

  // Crop geometries
  const wheatGeo = track(new THREE.CylinderGeometry(0.06, 0.09, 1.18, 5)).translate(0, 0.59, 0);
  const cornGeo = track(new THREE.CylinderGeometry(0.08, 0.12, 1.85, 5)).translate(0, 0.925, 0);
  const sfStemGeo = track(new THREE.CylinderGeometry(0.06, 0.08, 1.65, 5)).translate(0, 0.825, 0);
  const sfBloomGeo = track(new THREE.CylinderGeometry(0.34, 0.28, 0.12, 8))
    .rotateX(Math.PI * 0.42)
    .translate(0, 1.68, 0.08);
  const pumpkinGeo = track(new THREE.DodecahedronGeometry(0.36, 1)).scale(1.15, 0.78, 1.15).translate(0, 0.26, 0);
  const cabbageGeo = track(new THREE.DodecahedronGeometry(0.3, 1)).scale(1.1, 0.72, 1.1).translate(0, 0.2, 0);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // Build each of the 4 agricultural crop plots + split-rail fences
  for (const plot of FARM_PLOTS) {
    const baseY = terrainHeightAt(plot.x, plot.z);

    // Raised plowed soil bed hugging terrain
    const bedMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(plot.halfW * 2, 0.18, plot.halfD * 2)),
      soilBedMat,
    );
    bedMesh.position.set(plot.x, baseY + 0.03, plot.z);
    bedMesh.receiveShadow = true;
    group.add(bedMesh);

    // Rustic Split-Rail Timber Perimeter Fence (with open entry gap on the trail-facing side!)
    const postGeo = track(new THREE.CylinderGeometry(0.07, 0.08, 1.18, 6));
    const railHGeo = track(new THREE.BoxGeometry(3.2, 0.09, 0.08));
    const fx0 = plot.x - plot.halfW - 0.5;
    const fx1 = plot.x + plot.halfW + 0.5;
    const fz0 = plot.z - plot.halfD - 0.5;
    const fz1 = plot.z + plot.halfD + 0.5;

    // North & South fence sides
    for (const fz of [fz0, fz1]) {
      for (let x = fx0; x <= fx1 + 0.1; x += 3.2) {
        const py = terrainHeightAt(x, fz);
        const post = new THREE.Mesh(postGeo, darkTimberMat);
        post.position.set(x, py + 0.55, fz);
        group.add(post);
        if (x + 3.2 <= fx1 + 0.2) {
          for (const ry of [0.42, 0.85]) {
            const rail = new THREE.Mesh(railHGeo, darkTimberMat);
            rail.position.set(x + 1.6, py + ry, fz);
            group.add(rail);
          }
        }
      }
    }
    // Outer East/West fence side (leave inner side open so tractor & 4x4 can inspect)
    const closedSideX = plot.x < 0 ? fx0 : fx1;
    const railVGeo = track(new THREE.BoxGeometry(0.08, 0.09, 3.2));
    for (let z = fz0; z <= fz1 + 0.1; z += 3.2) {
      const py = terrainHeightAt(closedSideX, z);
      const post = new THREE.Mesh(postGeo, darkTimberMat);
      post.position.set(closedSideX, py + 0.55, z);
      group.add(post);
      if (z + 3.2 <= fz1 + 0.2) {
        for (const ry of [0.42, 0.85]) {
          const rail = new THREE.Mesh(railVGeo, darkTimberMat);
          rail.position.set(closedSideX, py + ry, z + 1.6);
          group.add(rail);
        }
      }
    }

    // Populate lush instanced crop rows inside the plowed bed
    const rowStepX = plot.crop === 'wheat' ? 0.92 : plot.crop === 'vegetables' ? 1.55 : 1.32;
    const rowStepZ = plot.crop === 'wheat' ? 0.95 : plot.crop === 'vegetables' ? 1.6 : 1.45;
    const positions: [number, number, number][] = [];

    for (let cx = plot.x - plot.halfW + 0.9; cx <= plot.x + plot.halfW - 0.9; cx += rowStepX) {
      for (let cz = plot.z - plot.halfD + 0.9; cz <= plot.z + plot.halfD - 0.9; cz += rowStepZ) {
        const jitterX = Math.sin(cx * 3.1 + cz * 1.7) * 0.14;
        const jitterZ = Math.cos(cx * 2.3 - cz * 2.9) * 0.14;
        const px = cx + jitterX;
        const pz = cz + jitterZ;
        positions.push([px, terrainHeightAt(px, pz) + 0.08, pz]);
      }
    }

    if (plot.crop === 'wheat') {
      const inst = track(new THREE.InstancedMesh(wheatGeo, wheatMat, positions.length));
      for (let i = 0; i < positions.length; i++) {
        const [px, py, pz] = positions[i];
        dummy.position.set(px, py, pz);
        dummy.rotation.set(0, (i * 1.37) % 6.28, 0);
        const sc = 0.88 + ((i * 17) % 10) * 0.035;
        dummy.scale.set(sc * 1.4, sc, sc * 1.4);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        color.setHSL(0.115 + (i % 5) * 0.008, 0.68, 0.52 + (i % 4) * 0.04);
        inst.setColorAt(i, color);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      group.add(inst);
    } else if (plot.crop === 'corn') {
      const inst = track(new THREE.InstancedMesh(cornGeo, cornStalkMat, positions.length));
      for (let i = 0; i < positions.length; i++) {
        const [px, py, pz] = positions[i];
        dummy.position.set(px, py, pz);
        dummy.rotation.set(0, (i * 0.9) % 6.28, 0);
        const sc = 0.9 + ((i * 13) % 7) * 0.04;
        dummy.scale.set(sc * 1.4, sc, sc * 1.4);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        color.setHSL(0.28 + (i % 4) * 0.014, 0.52, 0.34 + (i % 3) * 0.04);
        inst.setColorAt(i, color);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      group.add(inst);
    } else if (plot.crop === 'sunflower') {
      const stems = track(new THREE.InstancedMesh(sfStemGeo, cornStalkMat, positions.length));
      const blooms = track(new THREE.InstancedMesh(sfBloomGeo, sunflowerHeadMat, positions.length));
      for (let i = 0; i < positions.length; i++) {
        const [px, py, pz] = positions[i];
        dummy.position.set(px, py, pz);
        dummy.rotation.set(0, 0.35 + ((i % 5) - 2) * 0.12, 0);
        const sc = 0.85 + ((i * 11) % 8) * 0.04;
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        stems.setMatrixAt(i, dummy.matrix);
        blooms.setMatrixAt(i, dummy.matrix);
      }
      stems.instanceMatrix.needsUpdate = true;
      blooms.instanceMatrix.needsUpdate = true;
      group.add(stems, blooms);
    } else {
      // Alternating Pumpkin & Lush Cabbage rows!
      const pPos = positions.filter((_, idx) => idx % 2 === 0);
      const cPos = positions.filter((_, idx) => idx % 2 === 1);
      const pInst = track(new THREE.InstancedMesh(pumpkinGeo, pumpkinMat, pPos.length));
      const cInst = track(new THREE.InstancedMesh(cabbageGeo, cabbageMat, cPos.length));
      pPos.forEach(([px, py, pz], i) => {
        dummy.position.set(px, py, pz);
        dummy.rotation.set(0, i * 1.1, 0);
        dummy.scale.setScalar(0.85 + (i % 4) * 0.12);
        dummy.updateMatrix();
        pInst.setMatrixAt(i, dummy.matrix);
      });
      cPos.forEach(([px, py, pz], i) => {
        dummy.position.set(px, py, pz);
        dummy.rotation.set(0, i * 0.8, 0);
        dummy.scale.setScalar(0.9 + (i % 3) * 0.12);
        dummy.updateMatrix();
        cInst.setMatrixAt(i, dummy.matrix);
      });
      pInst.instanceMatrix.needsUpdate = true;
      cInst.instanceMatrix.needsUpdate = true;
      group.add(pInst, cInst);
    }
  }

  // =========================================================================
  // CLASSIC RED FARM BARN, GRAIN SILO, SPINNING WINDMILL, HAY BALES & TRACTOR
  // =========================================================================
  const barnX = -78;
  const barnZ = 7;
  const barnY = terrainHeightAt(barnX, barnZ);
  const barn = new THREE.Group();
  barn.position.set(barnX, barnY, barnZ);
  barn.rotation.y = Math.PI * 0.5;

  // Barn foundation, red timber walls, white X-braced barn doors & gambrel roof
  const barnFound = new THREE.Mesh(track(new THREE.BoxGeometry(8.8, 0.7, 7.0)), stoneMat);
  barnFound.position.y = 0.25;
  barnFound.receiveShadow = true;
  barn.add(barnFound);

  const barnBody = new THREE.Mesh(track(new THREE.BoxGeometry(8.4, 4.4, 6.6)), barnRedMat);
  barnBody.position.y = 2.75;
  barnBody.castShadow = !isSoftwareGl;
  barnBody.receiveShadow = true;
  barn.add(barnBody);

  // Gambrel barn roof
  const gShape = new THREE.Shape();
  gShape.moveTo(-4.6, 0);
  gShape.lineTo(-3.1, 2.2);
  gShape.lineTo(0, 3.3);
  gShape.lineTo(3.1, 2.2);
  gShape.lineTo(4.6, 0);
  gShape.closePath();
  const gRoofGeo = track(new THREE.ExtrudeGeometry(gShape, { depth: 7.4, bevelEnabled: false }));
  gRoofGeo.translate(0, 0, -3.7);
  const gRoof = new THREE.Mesh(gRoofGeo, shingleMat);
  gRoof.position.y = 4.9;
  gRoof.castShadow = !isSoftwareGl;
  barn.add(gRoof);

  // White double barn door trim & warm loft window
  const doorFrame = new THREE.Mesh(track(new THREE.BoxGeometry(3.1, 3.0, 0.18)), barnTrimMat);
  doorFrame.position.set(0, 2.05, 3.34);
  barn.add(doorFrame);
  const doorInner = new THREE.Mesh(track(new THREE.BoxGeometry(2.75, 2.7, 0.22)), barnRedMat);
  doorInner.position.set(0, 2.05, 3.35);
  barn.add(doorInner);
  const loftWin = new THREE.Mesh(track(new THREE.PlaneGeometry(1.4, 1.4)), cabinWindowMat);
  loftWin.position.set(0, 5.8, 3.72);
  barn.add(loftWin);

  // Adjacent Cylindrical Metallic Grain Silo with dome cap
  const siloBody = new THREE.Mesh(track(new THREE.CylinderGeometry(1.75, 1.85, 8.6, 16)), siloMetalMat);
  siloBody.position.set(5.9, 4.3, -1.2);
  siloBody.castShadow = !isSoftwareGl;
  barn.add(siloBody);
  const siloDome = new THREE.Mesh(
    track(new THREE.SphereGeometry(1.76, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    siloMetalMat,
  );
  siloDome.position.set(5.9, 8.55, -1.2);
  barn.add(siloDome);

  group.add(barn);
  boxColliders.push({
    minX: barnX - 5.2,
    maxX: barnX + 5.2,
    minZ: barnZ - 7.5,
    maxZ: barnZ + 6.2,
    height: barnY + 8.5,
  });

  // Animated Wooden Farm Windmill beside the East Sunburst & Vegetable Farm
  const wmX = 54;
  const wmZ = 3.5;
  const wmY = terrainHeightAt(wmX, wmZ);
  const windmill = new THREE.Group();
  windmill.position.set(wmX, wmY, wmZ);
  windmill.rotation.y = -1.2;

  const wmBase = new THREE.Mesh(track(new THREE.CylinderGeometry(1.05, 1.85, 7.6, 8)), darkTimberMat);
  wmBase.position.y = 3.8;
  wmBase.castShadow = !isSoftwareGl;
  windmill.add(wmBase);

  const wmCap = new THREE.Mesh(track(new THREE.ConeGeometry(1.35, 1.5, 8)), shingleMat);
  wmCap.position.y = 8.2;
  windmill.add(wmCap);

  const windmillRotor = new THREE.Group();
  windmillRotor.position.set(0, 7.0, 1.25);
  const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.28, 0.5, 10)).rotateX(Math.PI / 2), darkTimberMat);
  windmillRotor.add(hub);

  const sailFrameGeo = track(new THREE.BoxGeometry(0.16, 4.1, 0.08));
  const sailClothGeo = track(new THREE.BoxGeometry(0.88, 3.25, 0.04));
  for (let b = 0; b < 4; b++) {
    const blade = new THREE.Group();
    blade.rotation.z = (b * Math.PI) / 2;
    const spar = new THREE.Mesh(sailFrameGeo, darkTimberMat);
    spar.position.y = 2.05;
    blade.add(spar);
    const cloth = new THREE.Mesh(sailClothGeo, barnTrimMat);
    cloth.position.set(0.45, 2.35, 0.03);
    cloth.rotation.y = 0.14;
    blade.add(cloth);
    windmillRotor.add(blade);
  }
  windmill.add(windmillRotor);
  group.add(windmill);
  cylinderColliders.push({ x: wmX, z: wmZ, radius: 1.9, height: wmY + 9 });

  // Rolled Cylindrical Straw Hay Bales scattered neatly around farm edges
  const hayGeo = track(new THREE.CylinderGeometry(0.76, 0.76, 1.25, 12)).rotateZ(Math.PI / 2);
  const haySpots: [number, number, number][] = [
    [-48, 4.2, 0.4],
    [-47.2, 5.8, -0.3],
    [-48.6, 6.2, 1.1],
    [-70, 25, 0.2],
    [-68.2, 25.5, 0.8],
    [54.5, 11.5, -0.5],
    [55.8, 13.0, 0.4],
  ];
  for (const [hx, hz, hrot] of haySpots) {
    const bale = new THREE.Mesh(hayGeo, hayMat);
    bale.position.set(hx, terrainHeightAt(hx, hz) + 0.72, hz);
    bale.rotation.y = hrot;
    bale.castShadow = !isSoftwareGl;
    bale.receiveShadow = true;
    group.add(bale);
    cylinderColliders.push({ x: hx, z: hz, radius: 0.9, height: 1.5 });
  }

  // Composite Multi-Part Vintage Red Farm Tractor parked along the farm lane!
  const trX = -49.5;
  const trZ = 10.5;
  const trY = terrainHeightAt(trX, trZ);
  const tractor = new THREE.Group();
  tractor.position.set(trX, trY, trZ);
  tractor.rotation.y = 1.15;

  const tHood = new THREE.Mesh(track(new THREE.BoxGeometry(1.15, 1.0, 2.2)), tractorRedMat);
  tHood.position.set(0, 1.25, -0.45);
  tHood.castShadow = !isSoftwareGl;
  tractor.add(tHood);
  const tCab = new THREE.Mesh(track(new THREE.BoxGeometry(1.42, 1.35, 1.32)), darkTimberMat);
  tCab.position.set(0, 1.92, 0.95);
  tractor.add(tCab);
  const tRoof = new THREE.Mesh(track(new THREE.BoxGeometry(1.56, 0.12, 1.48)), barnTrimMat);
  tRoof.position.set(0, 2.62, 0.95);
  tractor.add(tRoof);
  const tExhaust = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.07, 1.15, 8)), siloMetalMat);
  tExhaust.position.set(0.45, 2.1, -1.05);
  tractor.add(tExhaust);

  const rearWheelGeo = track(new THREE.CylinderGeometry(0.84, 0.84, 0.42, 14)).rotateZ(Math.PI / 2);
  const frontWheelGeo = track(new THREE.CylinderGeometry(0.46, 0.46, 0.28, 12)).rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    const rw = new THREE.Mesh(rearWheelGeo, tireMat);
    rw.position.set(side * 0.95, 0.84, 0.88);
    tractor.add(rw);
    const fw = new THREE.Mesh(frontWheelGeo, tireMat);
    fw.position.set(side * 0.78, 0.46, -1.18);
    tractor.add(fw);
  }
  group.add(tractor);
  cylinderColliders.push({ x: trX, z: trZ, radius: 1.85, height: trY + 2.7 });

  return {
    group,
    update: (dt: number, elapsed: number) => {
      cropWindUniforms.uTime.value = elapsed;
      windmillRotor.rotation.z -= dt * 0.85;
    },
  };
}
