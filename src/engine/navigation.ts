import * as THREE from 'three';
import { WORLD_ZONES } from '../data/portfolioData';
import { PortfolioZoneId } from '../types/portfolio';
import { FOREST_BRIDGES, groundInfoAt } from './terrain';

interface GraphNode {
  id: string;
  x: number;
  z: number;
  neighbors: number[];
}

/**
 * Builds a connected waypoint graph across the forest valley linking all 5 cabins and all 3 wooden bridges
 * (including bridge approach nodes on both banks so routes cleanly align with each bridge!).
 */
function buildValleyGraph(): GraphNode[] {
  const nodes: GraphNode[] = [];
  const addNode = (id: string, x: number, z: number): number => {
    const idx = nodes.length;
    nodes.push({ id, x, z, neighbors: [] });
    return idx;
  };
  const connect = (a: number, b: number) => {
    if (!nodes[a].neighbors.includes(b)) nodes[a].neighbors.push(b);
    if (!nodes[b].neighbors.includes(a)) nodes[b].neighbors.push(a);
  };

  // 0..4: Portfolio cabin yard arrival points (right in front of each cabin clearing)
  const zoneNodes: Record<PortfolioZoneId, number> = {
    about: addNode('about', -14, 15.5),
    projects: addNode('projects', 37.5, -31.5),
    skills: addNode('skills', -39.5, -28.5),
    experience: addNode('experience', -38.5, 39.5),
    contact: addNode('contact', 37.5, 33.5),
  };

  // For each bridge, create West approach -> Bridge center -> East approach so route always crosses squarely
  const bridgeWest: number[] = [];
  const bridgeMid: number[] = [];
  const bridgeEast: number[] = [];

  for (let i = 0; i < FOREST_BRIDGES.length; i++) {
    const b = FOREST_BRIDGES[i];
    const halfSpan = b.length * 0.5 + 3.2;
    const cos = Math.cos(b.rotationY);
    const sin = Math.sin(b.rotationY);
    const wx = b.x - halfSpan * cos;
    const wz = b.z + halfSpan * sin;
    const ex = b.x + halfSpan * cos;
    const ez = b.z - halfSpan * sin;

    const wIdx = addNode(`b${i}-w`, wx, wz);
    const mIdx = addNode(`b${i}-m`, b.x, b.z);
    const eIdx = addNode(`b${i}-e`, ex, ez);
    connect(wIdx, mIdx);
    connect(mIdx, eIdx);
    bridgeWest.push(wIdx);
    bridgeMid.push(mIdx);
    bridgeEast.push(eIdx);
  }

  // West bank connections
  connect(zoneNodes.skills, zoneNodes.about);
  connect(zoneNodes.about, zoneNodes.experience);
  connect(zoneNodes.skills, bridgeWest[0]);
  connect(zoneNodes.about, bridgeWest[0]);
  connect(zoneNodes.about, bridgeWest[1]);
  connect(zoneNodes.experience, bridgeWest[1]);
  connect(zoneNodes.experience, bridgeWest[2]);
  connect(bridgeWest[0], bridgeWest[1]);
  connect(bridgeWest[1], bridgeWest[2]);

  // East bank connections
  connect(zoneNodes.projects, zoneNodes.contact);
  connect(zoneNodes.projects, bridgeEast[0]);
  connect(zoneNodes.projects, bridgeEast[1]);
  connect(zoneNodes.contact, bridgeEast[1]);
  connect(zoneNodes.contact, bridgeEast[2]);
  connect(bridgeEast[0], bridgeEast[1]);
  connect(bridgeEast[1], bridgeEast[2]);

  return nodes;
}

const VALLEY_GRAPH = buildValleyGraph();

/**
 * Computes a smooth, bridge-respecting 2D/3D ground navigation polyline from the player's
 * current (startX, startZ) position to the selected portfolio zone using Dijkstra over the valley graph.
 */
export function computeNavigationPath(
  startX: number,
  startZ: number,
  targetZoneId: PortfolioZoneId,
): { x: number; z: number }[] {
  const goalIdx = VALLEY_GRAPH.findIndex((n) => n.id === targetZoneId);
  if (goalIdx < 0) return [];

  const goalZone = WORLD_ZONES.find((z) => z.id === targetZoneId);
  const directDist = Math.hypot(
    VALLEY_GRAPH[goalIdx].x - startX,
    VALLEY_GRAPH[goalIdx].z - startZ,
  );
  if (directDist < 12) {
    return [
      { x: startX, z: startZ },
      { x: VALLEY_GRAPH[goalIdx].x, z: VALLEY_GRAPH[goalIdx].z },
    ];
  }

  // Pick nearest graph node on the SAME side of the river (or bridge mid) so we never route through water
  const startNodeIdx = findNearestReachableNode(startX, startZ);

  // Dijkstra shortest path from startNodeIdx -> goalIdx
  const nCount = VALLEY_GRAPH.length;
  const dist = new Float64Array(nCount).fill(Infinity);
  const prev = new Int32Array(nCount).fill(-1);
  const visited = new Uint8Array(nCount);
  dist[startNodeIdx] = 0;

  for (let step = 0; step < nCount; step++) {
    let u = -1;
    let bestD = Infinity;
    for (let i = 0; i < nCount; i++) {
      if (!visited[i] && dist[i] < bestD) {
        bestD = dist[i];
        u = i;
      }
    }
    if (u === -1 || u === goalIdx) break;
    visited[u] = 1;

    const nu = VALLEY_GRAPH[u];
    for (const v of nu.neighbors) {
      if (visited[v]) continue;
      const nv = VALLEY_GRAPH[v];
      const w = Math.hypot(nv.x - nu.x, nv.z - nu.z);
      if (dist[u] + w < dist[v]) {
        dist[v] = dist[u] + w;
        prev[v] = u;
      }
    }
  }

  const rawPoints: { x: number; z: number }[] = [];
  let cur = goalIdx;
  while (cur !== -1) {
    rawPoints.push({ x: VALLEY_GRAPH[cur].x, z: VALLEY_GRAPH[cur].z });
    cur = prev[cur];
  }
  rawPoints.reverse();

  // Prepend player's current position, skipping first node if player is already past it toward node 1
  if (rawPoints.length >= 2) {
    const p0 = rawPoints[0];
    const p1 = rawPoints[1];
    const dTo0 = Math.hypot(startX - p0.x, startZ - p0.z);
    const d01 = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    const dTo1 = Math.hypot(startX - p1.x, startZ - p1.z);
    if (dTo0 < 8 || (dTo1 < d01 && dTo0 < d01 * 0.75)) {
      rawPoints.shift();
    }
  }

  const finalControl = [{ x: startX, z: startZ }, ...rawPoints];
  if (goalZone) {
    const last = finalControl[finalControl.length - 1];
    if (Math.hypot(last.x - goalZone.spawnX, last.z - goalZone.spawnZ) > 3.5) {
      finalControl.push({ x: goalZone.spawnX, z: goalZone.spawnZ });
    }
  }

  return finalControl;
}

function findNearestReachableNode(x: number, z: number): number {
  let bestIdx = 0;
  let bestScore = Infinity;

  // River side sign (negative = west bank, positive = east bank)
  const riverXAtZ = Math.sin(z * 0.036) * 20 + Math.cos(z * 0.017) * 9 + 6;
  const playerSide = Math.sign(x - riverXAtZ);

  for (let i = 0; i < VALLEY_GRAPH.length; i++) {
    const n = VALLEY_GRAPH[i];
    const d = Math.hypot(n.x - x, n.z - z);
    const nodeRiverX = Math.sin(n.z * 0.036) * 20 + Math.cos(n.z * 0.017) * 9 + 6;
    const nodeSide = Math.sign(n.x - nodeRiverX);
    const isBridgeMid = n.id.endsWith('-m');
    // Strongly prefer nodes on the same riverbank so the vehicle enters via a bridge
    const crossPenalty = !isBridgeMid && playerSide !== 0 && nodeSide !== playerSide ? 65 : 0;
    const score = d + crossPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Generates a smooth, densely sampled 3D ground-hugging navigation ribbon mesh with animated
 * glowing directional chevrons pointing toward the destination!
 */
export interface GroundRouteGuide {
  mesh: THREE.Mesh;
  beaconBeam: THREE.Mesh;
  updatePath: (startX: number, startZ: number, targetZoneId: PortfolioZoneId | null) => number;
  updateAnimation: (elapsed: number) => void;
  dispose: () => void;
}

const MAX_RIBBON_SEGS = 110;

export function createGroundRouteGuide(): GroundRouteGuide {
  const vertCount = (MAX_RIBBON_SEGS + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let i = 0; i < MAX_RIBBON_SEGS; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.setDrawRange(0, 0);

  const uniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(0xf59e0b) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;

      void main() {
        // Animated forward-flowing chevron arrows along the ground path
        float edge = 1.0 - abs(vUv.x * 2.0 - 1.0);
        float chevronCoord = fract(vUv.y * 0.42 - uTime * 1.55 - abs(vUv.x - 0.5) * 0.85);
        float arrowBand = smoothstep(0.15, 0.45, chevronCoord) * smoothstep(0.88, 0.52, chevronCoord);
        float borderRail = smoothstep(0.0, 0.16, edge) * smoothstep(0.32, 0.14, edge);

        float alpha = (arrowBand * 0.78 * smoothstep(0.04, 0.25, edge)) + borderRail * 0.45;
        // Fade gently near the player's bumper
        float startFade = smoothstep(0.0, 4.5, vUv.y);
        alpha *= startFade;

        vec3 col = mix(uColor, vec3(1.0, 0.96, 0.82), arrowBand * 0.55);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.9));
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 3;

  // Vertical soft destination guide pillar at target cabin
  const beamGeo = new THREE.CylinderGeometry(0.45, 2.2, 26, 16, 1, true);
  beamGeo.translate(0, 13, 0);
  const beamMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uColor: uniforms.uColor,
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float fadeY = pow(1.0 - vUv.y, 1.8) * smoothstep(0.0, 0.08, vUv.y);
        float pulse = 0.75 + 0.25 * sin(uTime * 3.0 - vUv.y * 8.0);
        gl_FragColor = vec4(uColor, fadeY * pulse * 0.38);
      }
    `,
  });
  const beaconBeam = new THREE.Mesh(beamGeo, beamMat);
  beaconBeam.visible = false;

  const updatePath = (
    startX: number,
    startZ: number,
    targetZoneId: PortfolioZoneId | null,
  ): number => {
    if (!targetZoneId) {
      mesh.visible = false;
      beaconBeam.visible = false;
      geo.setDrawRange(0, 0);
      return 0;
    }

    const ctrl = computeNavigationPath(startX, startZ, targetZoneId);
    if (ctrl.length < 2) {
      mesh.visible = false;
      beaconBeam.visible = false;
      return 0;
    }

    const zoneDef = WORLD_ZONES.find((z) => z.id === targetZoneId);
    if (zoneDef) {
      uniforms.uColor.value.set(zoneDef.accentHex);
      const gy = groundInfoAt(zoneDef.spawnX, zoneDef.spawnZ).height;
      beaconBeam.position.set(zoneDef.spawnX, gy, zoneDef.spawnZ);
      beaconBeam.visible = true;
    }

    // Build smooth Catmull-Rom curve in XZ and sample along terrain + bridge heights
    const v3Pts = ctrl.map((p) => new THREE.Vector3(p.x, 0, p.z));
    const curve = new THREE.CatmullRomCurve3(v3Pts, false, 'centripetal', 0.35);
    const totalLen = curve.getLength();
    const segs = Math.min(MAX_RIBBON_SEGS, Math.max(12, Math.round(totalLen / 1.8)));

    const halfWidth = 1.38;
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const uvAttr = geo.attributes.uv as THREE.BufferAttribute;

    let accumLen = 0;
    let prevPt: THREE.Vector3 | null = null;

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const pt = curve.getPoint(t);
      const tan = curve.getTangent(t);
      if (prevPt) accumLen += pt.distanceTo(prevPt);
      prevPt = pt;

      const rightX = -tan.z;
      const rightZ = tan.x;
      const rLen = Math.hypot(rightX, rightZ) || 1;
      const rx = (rightX / rLen) * halfWidth;
      const rz = (rightZ / rLen) * halfWidth;

      const lx = pt.x - rx;
      const lz = pt.z - rz;
      const rpx = pt.x + rx;
      const rpz = pt.z + rz;

      const cInfo = groundInfoAt(pt.x, pt.z);
      const ly = Math.max(groundInfoAt(lx, lz).height, cInfo.height) + 0.16;
      const ry = Math.max(groundInfoAt(rpx, rpz).height, cInfo.height) + 0.16;

      posAttr.setXYZ(i * 2, lx, ly, lz);
      posAttr.setXYZ(i * 2 + 1, rpx, ry, rpz);
      uvAttr.setXY(i * 2, 0, accumLen);
      uvAttr.setXY(i * 2 + 1, 1, accumLen);
    }

    posAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
    geo.setDrawRange(0, segs * 6);
    mesh.visible = true;
    return Math.round(totalLen);
  };

  return {
    mesh,
    beaconBeam,
    updatePath,
    updateAnimation: (elapsed: number) => {
      uniforms.uTime.value = elapsed;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
      beamGeo.dispose();
      beamMat.dispose();
    },
  };
}
