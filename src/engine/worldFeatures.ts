import * as THREE from 'three';
import { PortfolioZoneId } from '../types/portfolio';
import { StaticBoxCollider, StaticCylinderCollider } from './physics';
import { terrainHeightAt } from './terrain';
import { createFlexBannerTexture } from './textures';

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
  stoneMat: THREE.Material;
  darkTimberMat: THREE.Material;
  lanternMat: THREE.Material;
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
    stoneMat,
    darkTimberMat,
    lanternMat,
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

  return {
    ringMesh,
    lanternMesh: lanternBeacon,
    baseY: padY + 2.0,
    flexFrontMat,
  };
}

