import * as THREE from 'three';
import { WORLD_ZONES } from '../data/portfolioData';
import { EnvironmentPreset } from '../types/portfolio';
import { DynamicProp, StaticBoxCollider, StaticCylinderCollider } from './physics';
import {
  bridgeDeckProfile,
  distanceToTrail,
  CIRCULAR_ROADS,
  FOREST_BRIDGES,
  RIVER_WATER_LEVEL,
  riverCenterX,
  riverHalfWidth,
  terrainHeightAt,
  WORLD_PLAY_RADIUS,
  worldToBridgeLocal,
} from './terrain';
import { ForestTextureLibrary } from './textures';
import { createWildlifeSystem } from './wildlife';
import {
  buildPortfolioFlexDisplay,
  buildRealisticFernGeo,
} from './worldFeatures';
import { loadTreePrototypes, TreePrototype, TreePrototypeLibrary } from './treeModels';
import { yieldFrames } from './assetQueue';

export interface ForestChunk {
  id: string;
  group: THREE.Group;
  boundingSphere: THREE.Sphere;
  isCore: boolean;
}

export interface ZoneBeaconVisual {
  zoneId: string;
  ringMesh: THREE.Mesh;
  lanternMesh: THREE.Mesh;
  baseY: number;
}

interface FireflyAgent {
  baseX: number;
  baseY: number;
  baseZ: number;
  ampX: number;
  ampY: number;
  ampZ: number;
  speed: number;
  phase: number;
  blinkSpeed: number;
}

interface WeatherDrop {
  rx: number;
  ry: number;
  rz: number;
  speed: number;
  driftPhase: number;
  rotSpeed: number;
  scale: number;
}

export interface ForestWorldBundle {
  root: THREE.Group;
  chunks: ForestChunk[];
  boxColliders: StaticBoxCollider[];
  cylinderColliders: StaticCylinderCollider[];
  props: DynamicProp[];
  beacons: ZoneBeaconVisual[];
  cabinWindowMat: THREE.MeshStandardMaterial;
  porchLanternMat: THREE.MeshStandardMaterial;
  flexFrontMats: THREE.MeshStandardMaterial[];
  waterUniforms: { uTime: { value: number }; uNightFactor: { value: number } };
  setEnvironmentTheme: (preset: EnvironmentPreset) => void;
  deformTerrainAt: (x: number, z: number, depth: number, radius: number, soilMix: number) => void;
  resetTerrainDeformation: () => void;
  updateLivingWorld: (
    dt: number,
    elapsed: number,
    nightFactor: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerHeading: number,
    vehicleNoiseRadius: number,
    hornPulseActive: boolean,
    thunderFlash?: number,
  ) => void;
  dispose: () => void;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _ffColor = new THREE.Color();
const _ffDummy = new THREE.Object3D();

export function buildForestWorld(
  seed: number,
  textures: ForestTextureLibrary,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  isMobile = false,
): ForestWorldBundle {
  const rng = mulberry32(seed);
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  const chunks: ForestChunk[] = [];
  const boxColliders: StaticBoxCollider[] = [];
  const cylinderColliders: StaticCylinderCollider[] = [];
  const props: DynamicProp[] = [];
  const beacons: ZoneBeaconVisual[] = [];
  const flexFrontMats: THREE.MeshStandardMaterial[] = [];
  const fireflies: FireflyAgent[] = [];
  const foliageCovers: { x: number; z: number }[] = [];
  const oakCrownMeshes: { mesh: THREE.InstancedMesh; tints: number[] }[] = [];
  const pineCanopyMeshes: { mesh: THREE.InstancedMesh; tints: number[] }[] = [];
  let nextPropId = 1;

  // Shared Woodland PBR Materials
  const darkTimberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4a311e,
      roughness: 0.88,
      metalness: 0.02,
    }),
  );

  const shingleMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.shingleMap,
      bumpMap: textures.shingleBump,
      bumpScale: 0.14,
      roughness: 0.86,
      metalness: 0.04,
    }),
  );

  const stoneMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.15,
      roughness: 0.9,
      metalness: 0.03,
    }),
  );

  const bridgePlankMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.bridgePlankMap,
      bumpMap: textures.bridgePlankBump,
      bumpScale: 0.12,
      roughness: 0.82,
      metalness: 0.02,
    }),
  );

  const cabinWindowMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.cabinWindowMap,
      emissiveMap: textures.cabinWindowEmissive,
      emissive: new THREE.Color(0xffca6b),
      emissiveIntensity: 0.18,
      roughness: 0.22,
      metalness: 0.12,
    }),
  );

  const porchLanternMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff3d1,
      emissive: 0xffb84d,
      emissiveIntensity: 0.65,
      roughness: 0.2,
    }),
  );

  // =========================================================================
  // 1. SCULPTED REALISTIC FOREST VALLEY TERRAIN WITH REAL-TIME TIRE DEFORMATION
  // =========================================================================
  const terrainSize = 420;
  const terrainSegs = 200;
  const terrainVertStride = terrainSegs + 1;
  const terrainGeo = track(
    new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegs, terrainSegs),
  );
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const colors = new Float32Array(posAttr.count * 3);
  const origTerrainY = new Float32Array(posAttr.count);
  const cGrass = new THREE.Color(0x4b703d);
  const cMoss = new THREE.Color(0x3a5c32);
  const cSunMeadow = new THREE.Color(0x698846);
  const cTrail = new THREE.Color(0x8c7051);
  const cFarmLoam = new THREE.Color(0x523924);
  const cSandBank = new THREE.Color(0x9a886b);
  const cRiverbed = new THREE.Color(0x3c4b47);
  const cRockRim = new THREE.Color(0x6b675e);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = terrainHeightAt(vx, vz);
    posAttr.setY(i, vy);
    origTerrainY[i] = vy;

    const noisePatch = Math.sin(vx * 0.09 + vz * 0.07) * 0.5 + 0.5;
    cTmp.copy(cGrass).lerp(cMoss, noisePatch * 0.6);

    const distFromOrigin = Math.hypot(vx, vz);
    if (vy > 1.2 && vy < 4.5) {
      cTmp.lerp(cSunMeadow, THREE.MathUtils.clamp((vy - 1.2) / 3.5, 0, 0.55));
    }

    // Dirt woodland trails
    const trailD = distanceToTrail(vx, vz);
    if (trailD < 4.6) {
      const t = THREE.MathUtils.smoothstep(4.6 - trailD, 0, 2.4);
      cTmp.lerp(cTrail, t * 0.88);
    }

    // Sandy/pebbly riverbanks & mossy riverbed (inside fenced valley only)
    if (distFromOrigin < WORLD_PLAY_RADIUS) {
      const rDist = Math.abs(vx - riverCenterX(vz));
      const rHW = riverHalfWidth(vz);
      if (rDist < rHW + 3.2) {
        const bankBlend = THREE.MathUtils.smoothstep(rHW + 3.2 - rDist, 0, 3.0);
        cTmp.lerp(vy < RIVER_WATER_LEVEL - 0.1 ? cRiverbed : cSandBank, bankBlend * 0.92);
      }
    }

    // Outer mountain rocky slopes
    if (distFromOrigin > 92 && vy > 7) {
      const rockT = THREE.MathUtils.clamp((vy - 7) / 14, 0, 0.88);
      cTmp.lerp(cRockRim, rockT);
    }

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  const origTerrainColors = new Float32Array(colors);
  const colorAttr = new THREE.BufferAttribute(colors, 3);
  colorAttr.setUsage(THREE.DynamicDrawUsage);
  terrainGeo.setAttribute('color', colorAttr);
  terrainGeo.computeVertexNormals();

  const terrainMat = track(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: textures.terrainDetailMap,
      bumpMap: textures.terrainBumpMap,
      bumpScale: 0.12,
      roughness: 0.94,
      metalness: 0.0,
    }),
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // Fast O(1) localized terrain vertex deformation (wheel ruts + raised edge berms + dark turned soil!)
  const cellSize = terrainSize / terrainSegs;
  const halfSize = terrainSize * 0.5;
  const deformTerrainAt = (
    wx: number,
    wz: number,
    depth: number,
    radius: number,
    soilMix: number,
  ) => {
    const gx = (wx + halfSize) / cellSize;
    const gz = (wz + halfSize) / cellSize;
    const radCells = Math.ceil(radius / cellSize) + 1;
    const ixMin = Math.max(1, Math.floor(gx) - radCells);
    const ixMax = Math.min(terrainSegs - 1, Math.ceil(gx) + radCells);
    const izMin = Math.max(1, Math.floor(gz) - radCells);
    const izMax = Math.min(terrainSegs - 1, Math.ceil(gz) + radCells);

    let modified = false;
    const rutR = 0.24;
    const rutG = 0.16;
    const rutB = 0.1;

    for (let iz = izMin; iz <= izMax; iz++) {
      for (let ix = ixMin; ix <= ixMax; ix++) {
        const idx = iz * terrainVertStride + ix;
        const vx = posAttr.getX(idx);
        const vz = posAttr.getZ(idx);
        const dist = Math.hypot(vx - wx, vz - wz);
        if (dist > radius * 1.35) continue;

        const origY = origTerrainY[idx];
        const currY = posAttr.getY(idx);

        if (dist < radius) {
          // Depress wheel track trough smoothly (clamped so ruts stay realistic up to -0.22m)
          const falloff = 1 - dist / radius;
          const smooth = falloff * falloff * (3 - 2 * falloff);
          const targetY = Math.max(origY - 0.22, currY - depth * smooth * 0.55);
          if (targetY < currY - 0.001) {
            posAttr.setY(idx, targetY);
            modified = true;
          }
          // Churn vertex color toward rich dark earth/mud
          const cMix = smooth * soilMix * 0.42;
          const ci = idx * 3;
          colors[ci] = THREE.MathUtils.lerp(colors[ci], rutR, cMix);
          colors[ci + 1] = THREE.MathUtils.lerp(colors[ci + 1], rutG, cMix);
          colors[ci + 2] = THREE.MathUtils.lerp(colors[ci + 2], rutB, cMix);
          modified = true;
        } else {
          // Subtle displaced-soil shoulder berm just outside tire wall
          const bermT = 1 - Math.abs(dist - radius * 1.15) / (radius * 0.22);
          if (bermT > 0) {
            const targetBerm = Math.min(origY + 0.032, currY + depth * 0.12 * bermT);
            if (targetBerm > currY + 0.0005) {
              posAttr.setY(idx, targetBerm);
              modified = true;
            }
          }
        }
      }
    }

    if (modified) {
      posAttr.needsUpdate = true;
      colorAttr.needsUpdate = true;
    }
  };

  const resetTerrainDeformation = () => {
    for (let i = 0; i < posAttr.count; i++) {
      posAttr.setY(i, origTerrainY[i]);
    }
    colors.set(origTerrainColors);
    posAttr.needsUpdate = true;
    colorAttr.needsUpdate = true;
  };

  // =========================================================================
  // 2. MEANDERING FLOWING RIVER WITH CUSTOM GLSL RIPPLE & SHORE FOAM SHADER
  // =========================================================================
  const waterUniforms = {
    uTime: { value: 0 },
    uNightFactor: { value: 0 },
    uRain: { value: 0 },
    uIce: { value: 0 },
  };
  const riverSegsZ = 140;
  const riverSegsX = 12;
  const riverGeo = track(new THREE.BufferGeometry());
  const rVerts: number[] = [];
  const rUvs: number[] = [];
  const rIndices: number[] = [];

  for (let iz = 0; iz <= riverSegsZ; iz++) {
    const tz = iz / riverSegsZ;
    const z = THREE.MathUtils.lerp(-106, 106, tz);
    const cx = riverCenterX(z);
    const hw = riverHalfWidth(z) + 2.4;
    for (let ix = 0; ix <= riverSegsX; ix++) {
      const tx = ix / riverSegsX;
      const x = cx + (tx * 2 - 1) * hw;
      rVerts.push(x, RIVER_WATER_LEVEL, z);
      rUvs.push(tx, tz * 22);
    }
  }
  const stride = riverSegsX + 1;
  for (let iz = 0; iz < riverSegsZ; iz++) {
    for (let ix = 0; ix < riverSegsX; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      rIndices.push(a, c, b, b, c, d);
    }
  }
  riverGeo.setAttribute('position', new THREE.Float32BufferAttribute(rVerts, 3));
  riverGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUvs, 2));
  riverGeo.setIndex(rIndices);
  riverGeo.computeVertexNormals();

  const riverMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.12,
      metalness: 0.08,
      transparent: true,
      depthWrite: false,
      opacity: 0.56,
    }),
  );
  riverMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.uniforms.uNightFactor = waterUniforms.uNightFactor;
    shader.uniforms.uRain = waterUniforms.uRain;
    shader.uniforms.uIce = waterUniforms.uIce;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uTime;\nvarying vec2 vRiverUv;\nvarying vec3 vRiverWorldPos;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vRiverUv = uv;
         vRiverWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         transformed.y += sin(vRiverWorldPos.z * 0.45 - uTime * 1.4 + vRiverWorldPos.x * 0.6) * 0.014;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         uniform float uNightFactor;
         uniform float uRain;
         uniform float uIce;
         varying vec2 vRiverUv;
         varying vec3 vRiverWorldPos;
         float waterHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
         }
         float waterNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(waterHash(i), waterHash(i + vec2(1.0, 0.0)), u.x),
             mix(waterHash(i + vec2(0.0, 1.0)), waterHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         // Edge distance (0 at riverbank, 0.5 at river center)
         float edgeDist = min(vRiverUv.x, 1.0 - vRiverUv.x);
         float bankMask = clamp(1.0 - edgeDist * 2.2, 0.0, 1.0);

         // 1. Crisp white shore edge (matching WaterSurface.js shoreNode)
         float shoreFoam = step(0.84, bankMask);

         // 2. Stepped organic shore ripples (matching WaterSurface.js ripplesNode)
         float ripplePhase = bankMask * 9.0 - uTime * 0.5;
         float rippleIdx = floor(ripplePhase);
         float rippleN = waterNoise(vRiverWorldPos.xz * 0.22 + rippleIdx * 2.7);
         float rippleVal = fract(ripplePhase) - (1.0 - smoothstep(0.0, 0.85, bankMask)) * 0.75 + rippleN * 0.72;
         float ripples = step(0.95, rippleVal) * (1.0 - uIce);

         // 3. Rain splash rings when rainy preset is active
         float splash = 0.0;
         if (uRain > 0.01) {
           vec2 cell = floor(vRiverWorldPos.xz * 0.55);
           vec2 local = fract(vRiverWorldPos.xz * 0.55) - 0.5;
           float rnd = waterHash(cell);
           float t = fract(uTime * 1.4 + rnd);
           float dist = length(local);
           float ring = smoothstep(0.05, 0.0, abs(dist - t * 0.42)) * (1.0 - t);
           splash = step(0.35, ring) * uRain * step(0.45, rnd);
         }

         // 4. Ice patches when snowfall preset is active
         float iceMask = 0.0;
         if (uIce > 0.01) {
           float iceN = waterNoise(vRiverWorldPos.xz * 0.35);
           iceMask = step(0.48, iceN + bankMask * 0.35) * uIce;
         }

         float detailMask = max(max(shoreFoam, ripples), max(splash, iceMask));

         // Rich turquoise-cyan shallow-to-deep gradient + crisp white foam/ripples (car portfolio style)
         vec3 shallowCol = mix(vec3(0.24, 0.72, 0.78), vec3(0.09, 0.22, 0.32), uNightFactor);
         vec3 deepCol = mix(vec3(0.08, 0.42, 0.56), vec3(0.04, 0.12, 0.22), uNightFactor);
         vec3 waterTint = mix(shallowCol, deepCol, smoothstep(0.06, 0.45, edgeDist));

         // Subtle water surface caustic shimmer
         float shimmer = waterNoise(vRiverWorldPos.xz * 0.45 + vec2(uTime * 0.28, -uTime * 0.22));
         waterTint += vec3(0.08, 0.14, 0.16) * smoothstep(0.55, 0.9, shimmer) * (1.0 - uNightFactor * 0.6);

         vec3 foamCol = mix(vec3(1.0, 1.0, 1.0), vec3(0.84, 0.92, 0.98), uNightFactor * 0.5);
         diffuseColor.rgb = mix(waterTint, foamCol, detailMask);
         diffuseColor.a = mix(0.54, 0.94, detailMask);`,
      );
  };

  const riverMesh = new THREE.Mesh(riverGeo, riverMat);
  riverMesh.receiveShadow = true;
  root.add(riverMesh);

  // =========================================================================
  // 3. TWO CONNECTED CIRCULAR ROAD TRACKS FAR FROM RIVERBANKS
  // =========================================================================
  const coreGroup = new THREE.Group();
  root.add(coreGroup);

  const roadSlabMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4b4f57,
      roughness: 0.84,
      metalness: 0.08,
    }),
  );
  const roadLineMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe6c875,
      roughness: 0.65,
      metalness: 0.04,
    }),
  );

  for (const road of CIRCULAR_ROADS) {
    const segs = 96;
    const halfW = road.width * 0.5;
    const roadGeo = track(new THREE.BufferGeometry());
    const verts: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const rIn = road.radius - halfW;
      const rOut = road.radius + halfW;

      const xIn = road.cx + cos * rIn;
      const zIn = road.cz + sin * rIn;
      const xOut = road.cx + cos * rOut;
      const zOut = road.cz + sin * rOut;

      verts.push(xIn, terrainHeightAt(xIn, zIn) + 0.045, zIn);
      verts.push(xOut, terrainHeightAt(xOut, zOut) + 0.045, zOut);
    }

    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    roadGeo.setIndex(indices);
    roadGeo.computeVertexNormals();

    const roadMesh = new THREE.Mesh(roadGeo, roadSlabMat);
    roadMesh.receiveShadow = true;
    coreGroup.add(roadMesh);

    // Continuous dashed center line along the circular road
    const dashGeo = track(new THREE.BoxGeometry(0.18, 0.04, 1.5));
    for (let i = 0; i < segs; i += 2) {
      const a = ((i + 0.5) / segs) * Math.PI * 2;
      const mx = road.cx + Math.cos(a) * road.radius;
      const mz = road.cz + Math.sin(a) * road.radius;
      const my = terrainHeightAt(mx, mz) + 0.055;
      const dash = new THREE.Mesh(dashGeo, roadLineMat);
      dash.position.set(mx, my, mz);
      dash.rotation.y = -a;
      coreGroup.add(dash);
    }
  }

  // =========================================================================
  // 4. FIVE OUTDOOR PORTFOLIO FLEX BILLBOARDS (ABOUT, PROJECTS, SKILLS, EXP, CONTACT)
  // =========================================================================
  const ringGeo = track(new THREE.RingGeometry(2.65, 3.15, 36)).rotateX(-Math.PI / 2);
  const helipadMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.helipadMap,
      roughness: 0.86,
      metalness: 0.04,
    }),
  );

  const flexLayouts: { rotY: number; helipad: boolean }[] = [
    { rotY: 0.28, helipad: false }, // About Flex
    { rotY: -2.4, helipad: false }, // Projects Flex
    { rotY: 0.85, helipad: false }, // Skills Flex
    { rotY: 2.35, helipad: false }, // Experience Flex
    { rotY: -2.15, helipad: false }, // Contact Me Flex
  ];

  WORLD_ZONES.forEach((zone, idx) => {
    const layout = flexLayouts[idx];
    const display = buildPortfolioFlexDisplay({
      zoneId: zone.id,
      x: zone.x,
      z: zone.z,
      rotY: layout.rotY,
      title: zone.shortLabel.toUpperCase(),
      subtitle: zone.subtitle,
      accentHex: zone.accentHex,
      accentNum: zone.accentNum,
      includeHelipad: layout.helipad,
      stoneMat,
      darkTimberMat,
      lanternMat: porchLanternMat,
      helipadMat,
      ringGeo,
      maxAnisotropy,
      isSoftwareGl,
      track,
      coreGroup,
      boxColliders,
      cylinderColliders,
    });
    beacons.push({
      zoneId: zone.id,
      ringMesh: display.ringMesh,
      lanternMesh: display.lanternMesh,
      baseY: display.baseY,
    });
    flexFrontMats.push(display.flexFrontMat);
  });

  // Interactive Knockable Wooden Supply Crates near Flex Plazas
  const crateGeo = track(new THREE.BoxGeometry(1.15, 1.15, 1.15));
  const crateMat = track(new THREE.MeshStandardMaterial({ map: textures.crateMap, roughness: 0.84 }));
  const crateSpots: [number, number][] = [
    [-7.5, 16.5],
    [-6.2, 16.2],
    [-38, -26],
    [-36.7, -26.2],
    [35, -28],
    [36.3, 31],
  ];
  for (const [cx, cz] of crateSpots) {
    const cy = terrainHeightAt(cx, cz) + 0.58;
    const cm = new THREE.Mesh(crateGeo, crateMat);
    cm.position.set(cx, cy, cz);
    cm.castShadow = !isSoftwareGl;
    cm.receiveShadow = true;
    coreGroup.add(cm);
    props.push({
      id: nextPropId++,
      kind: 'crate',
      mesh: cm,
      radius: 0.72,
      halfHeight: 0.58,
      mass: 1.35,
      restitution: 0.25,
      x: cx,
      y: cy,
      z: cz,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      avx: 0,
      avy: 0,
      avz: 0,
      homeX: cx,
      homeY: cy,
      homeZ: cz,
    });
  }

  // =========================================================================
  // 4.6 WOODEN PERIMETER BOUNDARY FENCE (PLAYABLE VALLEY BORDER)
  // =========================================================================
  const boundaryR = WORLD_PLAY_RADIUS + 1.8;
  const fenceSegs = 148;
  const fencePts: { x: number; y: number; z: number; open: boolean }[] = [];
  for (let i = 0; i < fenceSegs; i++) {
    const ang = (i / fenceSegs) * Math.PI * 2;
    const fx = Math.cos(ang) * boundaryR;
    const fz = Math.sin(ang) * boundaryR;
    const open = Math.abs(fx - riverCenterX(fz)) < riverHalfWidth(fz) + 1.4;
    const fy = terrainHeightAt(fx, fz);
    fencePts.push({ x: fx, y: fy, z: fz, open });
  }

  const postSpots = fencePts.filter((p) => !p.open);
  const railSegs: { a: (typeof fencePts)[number]; b: (typeof fencePts)[number] }[] = [];
  for (let i = 0; i < fenceSegs; i++) {
    const a = fencePts[i];
    const b = fencePts[(i + 1) % fenceSegs];
    if (!a.open && !b.open) railSegs.push({ a, b });
  }

  if (postSpots.length > 0) {
    const fencePostGeo = track(new THREE.CylinderGeometry(0.11, 0.13, 1.45, 7));
    const fencePostInst = track(new THREE.InstancedMesh(fencePostGeo, darkTimberMat, postSpots.length));
    fencePostInst.castShadow = !isSoftwareGl && !isMobile;
    fencePostInst.receiveShadow = true;

    const fDummy = new THREE.Object3D();
    for (let i = 0; i < postSpots.length; i++) {
      const p = postSpots[i];
      fDummy.position.set(p.x, p.y + 0.55, p.z);
      fDummy.rotation.set(0, 0, 0);
      fDummy.scale.set(1, 1, 1);
      fDummy.updateMatrix();
      fencePostInst.setMatrixAt(i, fDummy.matrix);
    }
    fencePostInst.instanceMatrix.needsUpdate = true;
    fencePostInst.computeBoundingSphere();
    coreGroup.add(fencePostInst);
  }

  if (railSegs.length > 0) {
    const fenceRailGeo = track(new THREE.BoxGeometry(1, 0.11, 0.08));
    const fenceRailInst = track(new THREE.InstancedMesh(fenceRailGeo, darkTimberMat, railSegs.length * 2));
    fenceRailInst.castShadow = !isSoftwareGl && !isMobile;
    fenceRailInst.receiveShadow = true;

    const fDummy = new THREE.Object3D();
    const xAxis = new THREE.Vector3(1, 0, 0);
    const dirVec = new THREE.Vector3();
    let rIdx = 0;
    for (let i = 0; i < railSegs.length; i++) {
      const { a, b } = railSegs[i];
      dirVec.set(b.x - a.x, b.y - a.y, b.z - a.z);
      const len = dirVec.length();
      dirVec.divideScalar(Math.max(0.001, len));
      fDummy.quaternion.setFromUnitVectors(xAxis, dirVec);
      fDummy.scale.set(len + 0.08, 1, 1);

      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const mz = (a.z + b.z) * 0.5;

      fDummy.position.set(mx, my + 0.52, mz);
      fDummy.updateMatrix();
      fenceRailInst.setMatrixAt(rIdx++, fDummy.matrix);

      fDummy.position.set(mx, my + 0.98, mz);
      fDummy.updateMatrix();
      fenceRailInst.setMatrixAt(rIdx++, fDummy.matrix);
    }
    fenceRailInst.instanceMatrix.needsUpdate = true;
    fenceRailInst.computeBoundingSphere();
    coreGroup.add(fenceRailInst);
  }

  chunks.push({
    id: 'valley-core',
    group: coreGroup,
    boundingSphere: new THREE.Sphere(new THREE.Vector3(0, 8, 0), 118),
    isCore: true,
  });

  // =========================================================================
  // 5. REALISTIC BOTANICAL FOREST (REAL-LEAF BROADLEAF & FEATHERED CONIFERS!)
  // =========================================================================
  const foliageWindUniforms = {
    uTime: { value: 0 },
    uWind: { value: 1.0 },
  };

  const attachTreeSway = (mat: THREE.MeshStandardMaterial, swayScale: number) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = foliageWindUniforms.uTime;
      shader.uniforms.uWind = foliageWindUniforms.uWind;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           #ifdef USE_INSTANCING
             vec3 tPos = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
           #else
             vec3 tPos = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
           #endif
           float hWeight = smoothstep(1.8, 7.5, position.y);
           float breeze = sin(tPos.x * 0.12 + tPos.z * 0.1 + uTime * 1.45 + position.y * 0.5) * ${swayScale.toFixed(3)};
           transformed.x += breeze * hWeight * uWind;
           transformed.z += breeze * 0.65 * hWeight * uWind;`,
        );
    };
  };

  // Realistic Alpha-Tested Woodland Fern Material
  const fernMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.fernFrondMap,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.86,
    }),
  );

  const rockMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x77736a,
      map: textures.stoneMap,
      roughness: 0.92,
      flatShading: true,
    }),
  );

  const fernGeo = track(buildRealisticFernGeo());
  const boulderGeo = track(new THREE.DodecahedronGeometry(1.0, 1)).scale(1.2, 0.72, 1.0);

  interface TreeInstanceSpec {
    x: number;
    y: number;
    z: number;
    s: number;
    rot: number;
    tint: number;
  }
  const treeChunkPlans: {
    group: THREE.Group;
    pines: TreeInstanceSpec[];
    oaks: TreeInstanceSpec[];
  }[] = [];
  let treeLibrary: TreePrototypeLibrary | null = null;
  let worldDisposed = false;

  // Clear-zone guard so trees & rocks never block trails, river, bridges, slopes, or flex boards
  const isInBridgeCorridor = (x: number, z: number): boolean => {
    for (const b of FOREST_BRIDGES) {
      const { lx, lz } = worldToBridgeLocal(b, x, z);
      if (Math.abs(lx) <= b.length * 0.5 + 15.0 && Math.abs(lz) <= b.width * 1.35) {
        return true;
      }
    }
    return false;
  };

  const isClearForTree = (x: number, z: number): boolean => {
    const rDist = Math.abs(x - riverCenterX(z));
    if (rDist < riverHalfWidth(z) + 3.6) return false;
    if (distanceToTrail(x, z) < 5.2) return false;
    for (const zDef of WORLD_ZONES) {
      if (Math.hypot(x - zDef.x, z - zDef.z) < 16.5) return false;
    }
    if (isInBridgeCorridor(x, z)) return false;
    return true;
  };

  // Partition woodland into 4x4 spatial chunks for aggressive frustum & distance culling
  const chunkGrid = [-90, -30, 30, 90];
  const dummy = new THREE.Object3D();
  const tintColor = new THREE.Color();

  for (const gx of chunkGrid) {
    for (const gz of chunkGrid) {
      const cGroup = new THREE.Group();
      root.add(cGroup);

      const pines: { x: number; y: number; z: number; s: number; rot: number; tint: number }[] = [];
      const oaks: { x: number; y: number; z: number; s: number; rot: number; tint: number }[] = [];
      const ferns: { x: number; y: number; z: number; s: number; rot: number; tint: number }[] = [];
      const rocks: { x: number; y: number; z: number; s: number; rot: number }[] = [];

      const attempts = 54;
      for (let a = 0; a < attempts; a++) {
        const px = gx + (rng() - 0.5) * 58;
        const pz = gz + (rng() - 0.5) * 58;
        // Keep trees, ferns & rocks inside the wooden fence so the flat outer plain is open for Godzilla & Kurama
        if (Math.hypot(px, pz) > WORLD_PLAY_RADIUS - 2.5) continue;

        const rDist = Math.abs(px - riverCenterX(pz));
        const rHW = riverHalfWidth(pz);

        if (!isInBridgeCorridor(px, pz) && rDist > rHW - 0.5 && rDist < rHW + 3.6 && rng() < 0.42) {
          const py = terrainHeightAt(px, pz);
          rocks.push({ x: px, y: py + 0.15, z: pz, s: 0.65 + rng() * 1.15, rot: rng() * Math.PI * 2 });
          continue;
        }

        if (!isClearForTree(px, pz)) continue;
        const py = terrainHeightAt(px, pz);
        if (py < 0.1) continue;

        const roll = rng();
        if (roll < 0.48) {
          const scale = 0.85 + rng() * 0.62;
          pines.push({ x: px, y: py - 0.12, z: pz, s: scale, rot: rng() * Math.PI * 2, tint: rng() });
          if (Math.hypot(px, pz) < WORLD_PLAY_RADIUS + 4) {
            cylinderColliders.push({ x: px, z: pz, radius: 0.42 * scale, height: 8.8 * scale });
            if (distanceToTrail(px, pz) > 8.5) foliageCovers.push({ x: px, z: pz });
          }
        } else if (roll < 0.8) {
          const scale = 0.84 + rng() * 0.54;
          oaks.push({ x: px, y: py - 0.12, z: pz, s: scale, rot: rng() * Math.PI * 2, tint: rng() });
          if (Math.hypot(px, pz) < WORLD_PLAY_RADIUS + 4) {
            cylinderColliders.push({ x: px, z: pz, radius: 0.52 * scale, height: 6.8 * scale });
            if (distanceToTrail(px, pz) > 8.5) foliageCovers.push({ x: px, z: pz });
          }
        } else if (roll < 0.93) {
          ferns.push({ x: px, y: py - 0.04, z: pz, s: 0.72 + rng() * 0.8, rot: rng() * Math.PI * 2, tint: rng() });
        } else {
          const scale = 0.7 + rng() * 1.25;
          rocks.push({ x: px, y: py + 0.1, z: pz, s: scale, rot: rng() * Math.PI * 2 });
          if (scale > 1.15 && Math.hypot(px, pz) < WORLD_PLAY_RADIUS) {
            cylinderColliders.push({ x: px, z: pz, radius: 0.85 * scale, height: 1.5 * scale });
          }
        }
      }

      if (pines.length > 0 || oaks.length > 0) {
        treeChunkPlans.push({ group: cGroup, pines, oaks });
      }

      if (ferns.length > 0) {
        const fernInst = track(new THREE.InstancedMesh(fernGeo, fernMat, ferns.length));
        for (let i = 0; i < ferns.length; i++) {
          const f = ferns[i];
          dummy.position.set(f.x, f.y, f.z);
          dummy.rotation.set(0, f.rot, 0);
          dummy.scale.set(f.s, f.s, f.s);
          dummy.updateMatrix();
          fernInst.setMatrixAt(i, dummy.matrix);
          tintColor.setHSL(0.27 + f.tint * 0.08, 0.44, 0.34 + f.tint * 0.12);
          fernInst.setColorAt(i, tintColor);
        }
        fernInst.instanceMatrix.needsUpdate = true;
        if (fernInst.instanceColor) fernInst.instanceColor.needsUpdate = true;
        fernInst.computeBoundingSphere();
        cGroup.add(fernInst);
      }

      if (rocks.length > 0) {
        const rockInst = track(new THREE.InstancedMesh(boulderGeo, rockMat, rocks.length));
        rockInst.receiveShadow = true;
        for (let i = 0; i < rocks.length; i++) {
          const r = rocks[i];
          dummy.position.set(r.x, r.y, r.z);
          dummy.rotation.set(r.rot * 0.2, r.rot, r.rot * 0.15);
          dummy.scale.set(r.s, r.s * 0.82, r.s * 1.1);
          dummy.updateMatrix();
          rockInst.setMatrixAt(i, dummy.matrix);
        }
        rockInst.instanceMatrix.needsUpdate = true;
        rockInst.computeBoundingSphere();
        cGroup.add(rockInst);
      }

      chunks.push({
        id: `grove-${gx}-${gz}`,
        group: cGroup,
        boundingSphere: new THREE.Sphere(new THREE.Vector3(gx, 6, gz), 46),
        isCore: false,
      });
    }
  }

  // =========================================================================
  // 6. REALISTIC LIVING WILDLIFE & BIRDS
  // =========================================================================
  const wildlife = createWildlifeSystem(
    seed,
    textures,
    foliageCovers,
    isSoftwareGl,
    cylinderColliders,
  );
  root.add(wildlife.root);

  // =========================================================================
  // 7. ATMOSPHERIC WEATHER PRECIPITATION (SNOWFALL, RAINY, SAKURA PETALS)
  // =========================================================================
  const weatherCount = 620;
  const weatherDrops: WeatherDrop[] = [];
  for (let i = 0; i < weatherCount; i++) {
    weatherDrops.push({
      rx: (rng() - 0.5) * 68,
      ry: rng() * 34,
      rz: (rng() - 0.5) * 68,
      speed: 0.75 + rng() * 0.55,
      driftPhase: rng() * Math.PI * 2,
      rotSpeed: (rng() - 0.5) * 4.5,
      scale: 0.7 + rng() * 0.7,
    });
  }

  const snowGeo = track(new THREE.IcosahedronGeometry(0.085, 0));
  const snowMat = track(
    new THREE.MeshBasicMaterial({ color: 0xf4f9ff, transparent: true, opacity: 0.88 }),
  );
  const snowInst = track(new THREE.InstancedMesh(snowGeo, snowMat, weatherCount));
  snowInst.frustumCulled = false;
  snowInst.visible = false;

  const rainGeo = track(new THREE.BoxGeometry(0.025, 0.95, 0.025));
  const rainMat = track(
    new THREE.MeshBasicMaterial({ color: 0xcbe4f7, transparent: true, opacity: 0.46 }),
  );
  const rainInst = track(new THREE.InstancedMesh(rainGeo, rainMat, weatherCount));
  rainInst.frustumCulled = false;
  rainInst.visible = false;

  const petalGeo = track(new THREE.PlaneGeometry(0.22, 0.14));
  const petalMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    }),
  );
  const sakuraInst = track(new THREE.InstancedMesh(petalGeo, petalMat, weatherCount));
  sakuraInst.frustumCulled = false;
  sakuraInst.visible = false;

  for (let i = 0; i < weatherCount; i++) {
    const d = weatherDrops[i];
    _ffDummy.position.set(d.rx, d.ry, d.rz);
    _ffDummy.rotation.set(0, 0, 0);
    _ffDummy.scale.setScalar(d.scale);
    _ffDummy.updateMatrix();
    snowInst.setMatrixAt(i, _ffDummy.matrix);
    rainInst.setMatrixAt(i, _ffDummy.matrix);
    sakuraInst.setMatrixAt(i, _ffDummy.matrix);
    _ffColor.setHSL(0.95 + (i % 5) * 0.008, 0.68, 0.76 + (i % 4) * 0.04);
    sakuraInst.setColorAt(i, _ffColor);
  }
  snowInst.instanceMatrix.needsUpdate = true;
  rainInst.instanceMatrix.needsUpdate = true;
  sakuraInst.instanceMatrix.needsUpdate = true;
  if (sakuraInst.instanceColor) sakuraInst.instanceColor.needsUpdate = true;
  root.add(snowInst, rainInst, sakuraInst);

  let activeEnvPreset: EnvironmentPreset = 'sakura';

  const setEnvironmentTheme = (preset: EnvironmentPreset) => {
    activeEnvPreset = preset;

    const isSnow = preset === 'snowfall';
    const isRain = preset === 'rainy';
    const isSakura = preset === 'sakura';

    snowInst.visible = isSnow;
    rainInst.visible = isRain;
    sakuraInst.visible = isSakura;

    foliageWindUniforms.uWind.value = isRain ? 1.9 : isSakura ? 1.4 : 1.0;
    waterUniforms.uRain.value = isRain ? 1.0 : 0.0;
    waterUniforms.uIce.value = isSnow ? 1.0 : 0.0;

    terrainMat.color.setHex(isSnow ? 0xedf4fc : isRain ? 0xc2ccd1 : isSakura ? 0xf8f3f0 : 0xffffff);
    terrainMat.roughness = isRain ? 0.36 : isSnow ? 0.88 : 0.94;
    shingleMat.color.setHex(isSnow ? 0xe5effa : isRain ? 0xaab4bc : 0xffffff);
    shingleMat.roughness = isRain ? 0.38 : 0.86;
    bridgePlankMat.roughness = isRain ? 0.34 : 0.82;

    // Transform Broadleaf crowns (Sakura Cherry Blossoms, Snow Frost, Wet Emerald, Natural GLB)
    for (const entry of oakCrownMeshes) {
      for (let i = 0; i < entry.tints.length; i++) {
        const t = entry.tints[i];
        if (isSakura) {
          tintColor.setHSL(0.945 + t * 0.035, 0.62 + t * 0.2, 0.78 + t * 0.14);
        } else if (isSnow) {
          tintColor.setHSL(0.58, 0.18, 0.84 + t * 0.14);
        } else if (isRain) {
          tintColor.setHSL(0.32 + t * 0.06, 0.25, 0.66 + t * 0.12);
        } else {
          tintColor.setHSL(0.25 + t * 0.08, 0.1, 0.86 + t * 0.14);
        }
        entry.mesh.setColorAt(i, tintColor);
      }
      if (entry.mesh.instanceColor) entry.mesh.instanceColor.needsUpdate = true;
    }

    // Transform Conifer canopies
    for (const entry of pineCanopyMeshes) {
      for (let i = 0; i < entry.tints.length; i++) {
        const t = entry.tints[i];
        if (isSnow) {
          tintColor.setHSL(0.55, 0.18, 0.78 + t * 0.16);
        } else if (isRain) {
          tintColor.setHSL(0.36 + t * 0.05, 0.2, 0.65 + t * 0.12);
        } else {
          tintColor.setHSL(0.35 + t * 0.06, 0.1, 0.86 + t * 0.14);
        }
        entry.mesh.setColorAt(i, tintColor);
      }
      if (entry.mesh.instanceColor) entry.mesh.instanceColor.needsUpdate = true;
    }
  };

  // Load 3D GLB tree models asynchronously and populate spatial chunks
  const populateTreeGroup = (
    cGroup: THREE.Group,
    specs: TreeInstanceSpec[],
    prototypes: TreePrototype[],
    foliageBucket: { mesh: THREE.InstancedMesh; tints: number[] }[],
  ) => {
    if (specs.length === 0 || prototypes.length === 0) return;

    const buckets: TreeInstanceSpec[][] = prototypes.map(() => []);
    for (let i = 0; i < specs.length; i++) {
      const idx = Math.min(prototypes.length - 1, Math.floor(specs[i].tint * prototypes.length));
      buckets[idx].push(specs[i]);
    }

    for (let pIdx = 0; pIdx < prototypes.length; pIdx++) {
      const groupSpecs = buckets[pIdx];
      if (groupSpecs.length === 0) continue;
      const proto = prototypes[pIdx];
      const tints = groupSpecs.map((s) => s.tint);

      for (const part of proto.parts) {
        const inst = track(new THREE.InstancedMesh(part.geometry, part.material, groupSpecs.length));
        inst.castShadow = !part.isFoliage && !isSoftwareGl;
        inst.receiveShadow = true;

        for (let i = 0; i < groupSpecs.length; i++) {
          const s = groupSpecs[i];
          dummy.position.set(s.x, s.y, s.z);
          dummy.rotation.set(0, s.rot, 0);
          dummy.scale.set(s.s, s.s * (0.92 + s.tint * 0.22), s.s);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
          if (part.isFoliage) {
            tintColor.setHSL(0.28 + s.tint * 0.08, 0.1, 0.86 + s.tint * 0.14);
            inst.setColorAt(i, tintColor);
          }
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        cGroup.add(inst);

        if (part.isFoliage) {
          foliageBucket.push({ mesh: inst, tints });
        }
      }
    }
  };

  const populateChunksGradually = async (
    kind: 'pines' | 'oaks',
    prototypes: TreePrototype[],
    foliageBucket: { mesh: THREE.InstancedMesh; tints: number[] }[],
  ) => {
    // Populate chunks nearest to player spawn (-12, 21) first
    const ordered = [...treeChunkPlans].sort((a, b) => {
      const a0 = a[kind][0];
      const b0 = b[kind][0];
      const da = a0 ? Math.hypot(a0.x + 12, a0.z - 21) : 1e9;
      const db = b0 ? Math.hypot(b0.x + 12, b0.z - 21) : 1e9;
      return da - db;
    });
    for (let i = 0; i < ordered.length; i++) {
      if (worldDisposed) return;
      const plan = ordered[i];
      populateTreeGroup(plan.group, plan[kind], prototypes, foliageBucket);
      if (i % 2 === 1) {
        await yieldFrames(1);
      }
    }
    setEnvironmentTheme(activeEnvPreset);
  };

  loadTreePrototypes(maxAnisotropy, attachTreeSway, async (conifers) => {
    if (worldDisposed) return;
    await populateChunksGradually('pines', conifers, pineCanopyMeshes);
  })
    .then(async (lib) => {
      if (worldDisposed) {
        lib.dispose();
        return;
      }
      treeLibrary = lib;
      await populateChunksGradually('oaks', lib.broadleafs, oakCrownMeshes);
    })
    .catch((err) => {
      console.error('Failed to load GLB tree models:', err);
    });

  // =========================================================================
  // 8. LUMINOUS GLOWING INSECTS (FIREFLIES!)
  // =========================================================================
  const fireflyCount = 88;
  const ffGeo = track(new THREE.SphereGeometry(0.11, 6, 6));
  const ffMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const fireflyInst = track(new THREE.InstancedMesh(ffGeo, ffMat, fireflyCount));
  fireflyInst.frustumCulled = false;

  for (let i = 0; i < fireflyCount; i++) {
    let fx: number;
    let fz: number;
    if (i < 42) {
      fz = (rng() - 0.5) * 140;
      const side = rng() > 0.5 ? 1 : -1;
      fx = riverCenterX(fz) + side * (riverHalfWidth(fz) + 0.6 + rng() * 6.5);
    } else if (i < 68) {
      const zDef = WORLD_ZONES[i % WORLD_ZONES.length];
      const ang = rng() * Math.PI * 2;
      const rad = 4 + rng() * 12;
      fx = zDef.x + Math.cos(ang) * rad;
      fz = zDef.z + Math.sin(ang) * rad;
    } else {
      fx = (rng() - 0.5) * 120;
      fz = (rng() - 0.5) * 120;
    }
    const baseY = Math.max(terrainHeightAt(fx, fz), RIVER_WATER_LEVEL + 0.3) + 0.8 + rng() * 2.8;
    fireflies.push({
      baseX: fx,
      baseY,
      baseZ: fz,
      ampX: 1.1 + rng() * 2.2,
      ampY: 0.4 + rng() * 0.9,
      ampZ: 1.1 + rng() * 2.2,
      speed: 0.45 + rng() * 0.65,
      phase: rng() * Math.PI * 2,
      blinkSpeed: 1.8 + rng() * 2.6,
    });

    _ffDummy.position.set(fx, baseY, fz);
    _ffDummy.scale.set(0.5, 0.5, 0.5);
    _ffDummy.updateMatrix();
    fireflyInst.setMatrixAt(i, _ffDummy.matrix);
    _ffColor.setHSL(0.18 + (i % 5) * 0.018, 0.95, 0.55);
    fireflyInst.setColorAt(i, _ffColor);
  }
  fireflyInst.instanceMatrix.needsUpdate = true;
  if (fireflyInst.instanceColor) fireflyInst.instanceColor.needsUpdate = true;
  root.add(fireflyInst);

  const fireflyGlowLightA = new THREE.PointLight(0xd9ff66, 0, 26, 1.8);
  fireflyGlowLightA.position.set(FOREST_BRIDGES[1].x, 2.5, FOREST_BRIDGES[1].z);
  const fireflyGlowLightB = new THREE.PointLight(0xffcc66, 0, 24, 1.8);
  fireflyGlowLightB.position.set(-14, 3.2, 14);
  root.add(fireflyGlowLightA, fireflyGlowLightB);

  // =========================================================================
  // LIVING ECOSYSTEM PER-FRAME UPDATE (ZERO GC)
  // =========================================================================
  const updateLivingWorld = (
    dt: number,
    elapsed: number,
    nightFactor: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerHeading: number,
    vehicleNoiseRadius: number,
    hornPulseActive: boolean,
    thunderFlash = 0,
  ) => {
    waterUniforms.uTime.value = elapsed;
    waterUniforms.uNightFactor.value = nightFactor;

    foliageWindUniforms.uTime.value = elapsed;

    // 1. Update realistic wildlife ecosystem & bird flocks
    wildlife.update(
      dt,
      elapsed,
      playerX,
      playerZ,
      playerHeading,
      vehicleNoiseRadius,
      hornPulseActive,
      activeEnvPreset,
      nightFactor,
      thunderFlash,
    );

    // 3. Update active atmospheric weather particles around the vehicle
    if (activeEnvPreset === 'snowfall' || activeEnvPreset === 'rainy' || activeEnvPreset === 'sakura') {
      const isRain = activeEnvPreset === 'rainy';
      const isSakura = activeEnvPreset === 'sakura';
      const targetInst = isRain ? rainInst : isSakura ? sakuraInst : snowInst;
      const fallRate = isRain ? 27.5 : isSakura ? 2.4 : 3.4;

      for (let i = 0; i < weatherCount; i++) {
        const d = weatherDrops[i];
        d.ry -= fallRate * d.speed * dt;
        if (isRain) {
          d.rx += 4.2 * dt;
        } else if (isSakura) {
          d.rx += (1.9 + Math.sin(elapsed * 1.5 + d.driftPhase) * 1.6) * dt;
          d.rz += Math.cos(elapsed * 1.2 + d.driftPhase) * 1.2 * dt;
        } else {
          d.rx += Math.sin(elapsed * 0.9 + d.driftPhase) * 1.1 * dt;
          d.rz += Math.cos(elapsed * 0.8 + d.driftPhase) * 0.8 * dt;
        }

        if (d.ry < -2) d.ry += 34;
        if (d.rx > 34) d.rx -= 68;
        if (d.rx < -34) d.rx += 68;
        if (d.rz > 34) d.rz -= 68;
        if (d.rz < -34) d.rz += 68;

        _ffDummy.position.set(playerX + d.rx, Math.max(0, playerY) + d.ry - 2, playerZ + d.rz);
        if (isRain) {
          _ffDummy.rotation.set(0, 0, -0.15);
          _ffDummy.scale.set(1, d.scale, 1);
        } else if (isSakura) {
          _ffDummy.rotation.set(
            elapsed * d.rotSpeed + d.driftPhase,
            elapsed * 1.8 + d.driftPhase,
            Math.sin(elapsed * 2.5 + d.driftPhase) * 0.9,
          );
          _ffDummy.scale.setScalar(d.scale);
        } else {
          _ffDummy.rotation.set(elapsed * d.rotSpeed, elapsed * 0.7, 0);
          _ffDummy.scale.setScalar(d.scale);
        }
        _ffDummy.updateMatrix();
        targetInst.setMatrixAt(i, _ffDummy.matrix);
      }
      targetInst.instanceMatrix.needsUpdate = true;
    }

    // 4. Update luminous glowing fireflies (skip matrix uploads during daytime)
    fireflyGlowLightA.intensity = isSoftwareGl ? 0 : nightFactor * 9.5;
    fireflyGlowLightB.intensity = isSoftwareGl ? 0 : nightFactor * 8.0;
    if (nightFactor <= 0.02) {
      fireflyInst.visible = false;
    } else {
      fireflyInst.visible = true;
      const nightBoost = 0.28 + nightFactor * 1.25;
      for (let i = 0; i < fireflies.length; i++) {
        const f = fireflies[i];
        const t = elapsed * f.speed + f.phase;
        const x = f.baseX + Math.sin(t) * f.ampX + Math.cos(t * 0.53) * 0.6;
        const y = f.baseY + Math.sin(t * 1.45) * f.ampY;
        const z = f.baseZ + Math.cos(t * 0.87) * f.ampZ;

        const pulse = 0.45 + 0.55 * Math.sin(elapsed * f.blinkSpeed + f.phase * 2.0);
        const sc = (0.45 + pulse * 0.95) * nightBoost;

        _ffDummy.position.set(x, y, z);
        _ffDummy.rotation.set(0, 0, 0);
        _ffDummy.scale.set(sc, sc, sc);
        _ffDummy.updateMatrix();
        fireflyInst.setMatrixAt(i, _ffDummy.matrix);

        _ffColor.setHSL(0.18 + (i % 5) * 0.018, 0.95, 0.42 + pulse * 0.35 * nightBoost);
        fireflyInst.setColorAt(i, _ffColor);
      }
      fireflyInst.instanceMatrix.needsUpdate = true;
      if (fireflyInst.instanceColor) fireflyInst.instanceColor.needsUpdate = true;
    }

    // 5. Animate discovery beacon rings & floating markers
    for (let i = 0; i < beacons.length; i++) {
      const b = beacons[i];
      b.lanternMesh.rotation.y = elapsed * 1.3 + i;
      b.lanternMesh.position.y = b.baseY + Math.sin(elapsed * 2.4 + i) * 0.24;
      const ringScale = 1 + Math.sin(elapsed * 2.8 + i) * 0.045;
      b.ringMesh.scale.set(ringScale, ringScale, 1);
    }
  };

  return {
    root,
    chunks,
    boxColliders,
    cylinderColliders,
    props,
    beacons,
    cabinWindowMat,
    porchLanternMat,
    flexFrontMats,
    waterUniforms,
    setEnvironmentTheme,
    deformTerrainAt,
    resetTerrainDeformation,
    updateLivingWorld,
    dispose: () => {
      worldDisposed = true;
      wildlife.dispose();
      treeLibrary?.dispose();
      for (const item of disposables) item.dispose();
    },
  };
}
