import * as THREE from 'three';
import { WORLD_ZONES } from '../data/portfolioData';

export type TerrainSurfaceType = 'trail' | 'bridge' | 'water' | 'grass';

export interface BridgeSpec {
  id: string;
  x: number;
  z: number;
  rotationY: number; // Three.js Y-rotation: local +X is bridge span, local +Z is bridge width
  length: number;
  width: number;
  archHeight: number;
  startGroundY: number;
  endGroundY: number;
}

export interface FarmPlotSpec {
  id: string;
  name: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  crop: 'wheat' | 'corn' | 'sunflower' | 'vegetables';
}

export interface WaterfallSpec {
  id: string;
  name: string;
  x: number;
  z: number;
  facingY: number; // Direction water cascades toward (+Z in local group space)
  width: number;
  height: number;
  poolRadius: number;
}

export const RIVER_WATER_LEVEL = -0.72;
export const WORLD_PLAY_RADIUS = 104;

/**
 * Agricultural & farming plots nestled in sunlit, fertile clearings away from trails and river.
 */
export const FARM_PLOTS: FarmPlotSpec[] = [
  { id: 'farm-wheat', name: 'Golden Wheat Field', x: -62, z: -2, halfW: 11.5, halfD: 7.5, crop: 'wheat' },
  { id: 'farm-corn', name: 'Sweet Corn Rows', x: -62, z: 16, halfW: 11.5, halfD: 7.2, crop: 'corn' },
  { id: 'farm-sunflower', name: 'Sunburst Meadow', x: 66, z: 12, halfW: 9.5, halfD: 7.5, crop: 'sunflower' },
  { id: 'farm-veg', name: 'Organic Vegetable Patch', x: 66, z: -6, halfW: 9.2, halfD: 6.8, crop: 'vegetables' },
];

/**
 * Meandering river centerline: x = riverCenterX(z).
 * Flows gracefully from North-East through the central valley toward South-West/South.
 */
export function riverCenterX(z: number): number {
  return Math.sin(z * 0.036) * 20 + Math.cos(z * 0.017) * 9 + 6;
}

/**
 * River half-width varies organically along its length.
 */
export function riverHalfWidth(z: number): number {
  return 6.6 + Math.sin(z * 0.055 + 1.2) * 1.4;
}

/**
 * Derivative dx/dz of the river centerline, used to align bridges perpendicularly to flow.
 */
export function riverSlopeDxDz(z: number): number {
  return Math.cos(z * 0.036) * 20 * 0.036 - Math.sin(z * 0.017) * 9 * 0.017;
}

/**
 * Two scenic cascading waterfalls feeding the valley ecosystem.
 */
export const WATERFALL_SITES: WaterfallSpec[] = [
  {
    id: 'cascadia-falls',
    name: 'Cascadia Falls',
    x: riverCenterX(-84),
    z: -84,
    facingY: 0.12,
    width: 11.5,
    height: 15.5,
    poolRadius: 9.5,
  },
  {
    id: 'emerald-falls',
    name: 'Emerald Cliff Falls',
    x: 78,
    z: -32,
    facingY: -1.42,
    width: 7.2,
    height: 12.0,
    poolRadius: 7.2,
  },
];

/**
 * Exact Three.js right-handed Y-rotation transforms between world (x, z) and bridge-local (lx, lz).
 * Matches `group.rotation.y = b.rotationY` identically so physics, terrain embankments,
 * guardrails, and visual timber planks align 1-to-1!
 */
export function worldToBridgeLocal(
  b: { x: number; z: number; rotationY: number },
  x: number,
  z: number,
): { lx: number; lz: number } {
  const dx = x - b.x;
  const dz = z - b.z;
  const cos = Math.cos(b.rotationY);
  const sin = Math.sin(b.rotationY);
  return {
    lx: dx * cos - dz * sin,
    lz: dx * sin + dz * cos,
  };
}

export function bridgeLocalToWorld(
  b: { x: number; z: number; rotationY: number },
  lx: number,
  lz: number,
): { x: number; z: number } {
  const cos = Math.cos(b.rotationY);
  const sin = Math.sin(b.rotationY);
  return {
    x: b.x + lx * cos + lz * sin,
    z: b.z - lx * sin + lz * cos,
  };
}

/**
 * Returns the FarmPlotSpec if (x, z) lies inside a cultivated farm field (with optional padding).
 */
export function getFarmPlotAt(x: number, z: number, pad = 0): FarmPlotSpec | null {
  for (let i = 0; i < FARM_PLOTS.length; i++) {
    const f = FARM_PLOTS[i];
    if (Math.abs(x - f.x) <= f.halfW + pad && Math.abs(z - f.z) <= f.halfD + pad) {
      return f;
    }
  }
  return null;
}

/**
 * Distance from (x, z) to a line segment (ax, az) -> (bx, bz)
 */
function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const apx = px - ax;
  const apz = pz - az;
  const abLenSq = abx * abx + abz * abz || 1;
  const t = THREE.MathUtils.clamp((apx * abx + apz * abz) / abLenSq, 0, 1);
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return Math.hypot(px - cx, pz - cz);
}

/**
 * Precomputed bridge anchor positions & rotations (ground end heights filled right after terrainHeightAt).
 */
const BRIDGE_GEOMETRY_SPECS = [-30, 4, 34].map((z, idx) => {
  const cx = riverCenterX(z);
  const slope = riverSlopeDxDz(z);
  const angleAcross = Math.atan2(-slope, 1);
  const length = riverHalfWidth(z) * 2 + 13.5; // Generous extension onto both riverbanks
  return {
    id: `bridge-${idx}`,
    x: cx,
    z,
    rotationY: -angleAcross,
    length,
    width: 7.0,
    archHeight: 0.9,
  };
});

export interface CircularRoadSpec {
  id: string;
  cx: number;
  cz: number;
  radius: number;
  width: number;
}

/**
 * Two large continuous circular driving tracks well away from the riverbanks.
 */
export const CIRCULAR_ROADS: CircularRoadSpec[] = [
  { id: 'west-loop', cx: -54, cz: 4, radius: 26, width: 5.4 },
  { id: 'east-loop', cx: 66, cz: 2, radius: 21, width: 5.4 },
];

export const TRAIL_SEGMENTS: [number, number, number, number][] = [];

export function distanceToTrail(x: number, z: number): number {
  let minD = Infinity;
  for (let i = 0; i < CIRCULAR_ROADS.length; i++) {
    const r = CIRCULAR_ROADS[i];
    const d = Math.abs(Math.hypot(x - r.cx, z - r.cz) - r.radius);
    if (d < minD) minD = d;
  }
  return minD;
}

/**
 * Smooth analytical forest valley terrain height (excluding bridge decks).
 * Guarantees gentle hills, flat portfolio plazas & agricultural terraces, carved riverbeds,
 * exact world-aligned bridge approach embankments, and rising perimeter ridges.
 */
export function terrainHeightAt(x: number, z: number): number {
  // Straight, flat playable valley floor and flat outer plain at 0.80m
  let h = 0.80;

  // Carve smooth, fordable meandering river channel inside the fenced valley
  const distCenter = Math.hypot(x, z);
  const riverFade = 1 - THREE.MathUtils.smoothstep(distCenter, WORLD_PLAY_RADIUS - 8, WORLD_PLAY_RADIUS - 1);
  if (riverFade > 0.001) {
    const rx = riverCenterX(z);
    const hw = riverHalfWidth(z);
    const distRiver = Math.abs(x - rx);
    const bankOuter = hw + 8.5;

    if (distRiver < bankOuter) {
      let riverH = 0.80;
      if (distRiver < hw) {
        const norm = distRiver / hw;
        const bedDepth = -1.35 + norm * norm * 0.72;
        riverH = Math.min(0.80, bedDepth);
      } else {
        const bankT = (distRiver - hw) / (bankOuter - hw);
        const smoothBank = bankT * bankT * (3 - 2 * bankT);
        riverH = THREE.MathUtils.lerp(-0.63, 0.80, smoothBank);
      }
      h = THREE.MathUtils.lerp(0.80, riverH, riverFade);
    }
  }

  // Smooth ground slope rising from flat ground (0.80m) up to raised bridge ends (2.35m)
  for (let i = 0; i < BRIDGE_GEOMETRY_SPECS.length; i++) {
    const b = BRIDGE_GEOMETRY_SPECS[i];
    const { lx, lz } = worldToBridgeLocal(b, x, z);
    const halfL = b.length * 0.5;
    const absLx = Math.abs(lx);
    const absLz = Math.abs(lz);

    if (absLx >= halfL - 2.0 && absLx <= halfL + 11.5 && absLz <= b.width * 1.15) {
      const lenFade =
        absLx <= halfL
          ? 1.0
          : THREE.MathUtils.smoothstep(halfL + 11.5 - absLx, 0, 11.5);
      const sideFade = THREE.MathUtils.smoothstep(b.width * 1.15 - absLz, 0, b.width * 0.45);
      const blend = lenFade * sideFade;
      h = THREE.MathUtils.lerp(h, 2.35, blend);
    }
  }

  return h;
}

/**
 * Three raised wooden bridges crossing the river above the flat ground level (2.35m).
 */
export const FOREST_BRIDGES: BridgeSpec[] = BRIDGE_GEOMETRY_SPECS.map((b) => {
  return {
    ...b,
    startGroundY: 2.35,
    endGroundY: 2.35,
  };
});

/**
 * Shared exact mathematical bridge deck surface height and slope for a given local lx in [-halfL, halfL].
 * Uses a C1-smooth raised cosine (0.5 * (1 + cos(pi * u))) so slope is ZERO at both ends —
 * completely eliminating entry/exit jolts and matching the visual timber planks 1-to-1!
 */
export function bridgeDeckProfile(
  b: BridgeSpec,
  lx: number,
): { y: number; slopeDyDlx: number } {
  const halfL = b.length * 0.5;
  const u = THREE.MathUtils.clamp(lx / halfL, -1, 1);
  const t = (u + 1) * 0.5; // 0 at start, 1 at end
  const baseLine = THREE.MathUtils.lerp(b.startGroundY, b.endGroundY, t);
  const arch = 0.5 * (1 + Math.cos(u * Math.PI)) * b.archHeight;
  const dBaseDlx = (b.endGroundY - b.startGroundY) / b.length;
  const dArchDlx = -0.5 * Math.sin(u * Math.PI) * (Math.PI / halfL) * b.archHeight;
  return {
    y: baseLine + arch + 0.04,
    slopeDyDlx: dBaseDlx + dArchDlx,
  };
}

/**
 * Checks if (x, z) lies on one of the wooden bridges using exact Three.js local coordinates.
 */
export function sampleBridgeAt(x: number, z: number): {
  onBridge: boolean;
  inCorridor: boolean;
  deckY: number;
  slopeDyDlx: number;
  bridge: BridgeSpec | null;
  localX: number;
  localZ: number;
  halfLength: number;
  halfWidth: number;
} {
  for (let i = 0; i < FOREST_BRIDGES.length; i++) {
    const b = FOREST_BRIDGES[i];
    const { lx, lz } = worldToBridgeLocal(b, x, z);

    const halfL = b.length * 0.5;
    const halfW = b.width * 0.5;
    if (Math.abs(lx) <= halfL + 0.6 && Math.abs(lz) <= halfW + 0.4) {
      const prof = bridgeDeckProfile(b, lx);
      const onDeck = Math.abs(lx) <= halfL + 0.15 && Math.abs(lz) <= halfW;
      return {
        onBridge: onDeck,
        inCorridor: true,
        deckY: prof.y,
        slopeDyDlx: prof.slopeDyDlx,
        bridge: b,
        localX: lx,
        localZ: lz,
        halfLength: halfL,
        halfWidth: halfW,
      };
    }
  }
  return {
    onBridge: false,
    inCorridor: false,
    deckY: -999,
    slopeDyDlx: 0,
    bridge: null,
    localX: 0,
    localZ: 0,
    halfLength: 0,
    halfWidth: 0,
  };
}

/**
 * Unified drivable/landable surface height & surface classification at (x, z).
 */
export function groundInfoAt(x: number, z: number): {
  height: number;
  surface: TerrainSurfaceType;
  waterDepth: number;
} {
  const terrainH = terrainHeightAt(x, z);
  const bridge = sampleBridgeAt(x, z);

  if (bridge.onBridge && bridge.deckY >= terrainH - 0.35) {
    return { height: bridge.deckY, surface: 'bridge', waterDepth: 0 };
  }

  const waterDepth = Math.max(0, RIVER_WATER_LEVEL - terrainH);
  if (waterDepth > 0.08) {
    return {
      height: Math.max(terrainH, RIVER_WATER_LEVEL - 0.85),
      surface: 'water',
      waterDepth,
    };
  }

  const trailD = distanceToTrail(x, z);
  if (trailD < 3.6) {
    return { height: terrainH, surface: 'trail', waterDepth: 0 };
  }

  return { height: terrainH, surface: 'grass', waterDepth: 0 };
}

/**
 * Computes unit surface normal at (x, z).
 * When on a wooden bridge, uses the EXACT analytical bridge arch normal rotated into world space
 * via Three.js right-handed Y-rotation.
 */
export function groundNormalAt(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  const bridge = sampleBridgeAt(x, z);
  if (bridge.onBridge && bridge.bridge) {
    const b = bridge.bridge;
    // Local normal (-slopeDyDlx, 1, 0) -> world via makeRotationY(b.rotationY)
    const cos = Math.cos(b.rotationY);
    const sin = Math.sin(b.rotationY);
    const nx = -bridge.slopeDyDlx * cos;
    const nz = bridge.slopeDyDlx * sin;
    return out.set(nx, 1, nz).normalize();
  }

  const eps = 0.6;
  const hL = terrainHeightAt(x - eps, z);
  const hR = terrainHeightAt(x + eps, z);
  const hD = terrainHeightAt(x, z - eps);
  const hU = terrainHeightAt(x, z + eps);
  return out.set(hL - hR, 2 * eps, hD - hU).normalize();
}
