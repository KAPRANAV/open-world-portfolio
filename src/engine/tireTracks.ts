import * as THREE from 'three';
import { CarPhysicsState } from './physics';
import { getFarmPlotAt, groundInfoAt, groundNormalAt } from './terrain';
import { ForestTextureLibrary } from './textures';

export interface TireTrackSystem {
  mesh: THREE.Mesh;
  update: (
    elapsed: number,
    car: CarPhysicsState,
    isSnow: boolean,
    isRain: boolean,
    deformTerrainAt?: (x: number, z: number, depth: number, radius: number, soilMix: number) => void,
  ) => void;
  clear: () => void;
  dispose: () => void;
}

interface WheelTracker {
  localX: number;
  localZ: number;
  isRear: boolean;
  hasPrev: boolean;
  prevX: number;
  prevY: number;
  prevZ: number;
  prevRightX: number;
  prevRightZ: number;
  uvDist: number;
}

const MAX_SEGMENTS = 640;
const TRACK_LIFETIME = 24.0; // Smoothly fades out over 24 seconds
const _nrm = new THREE.Vector3();

/**
 * Dynamic, fading tire skid marks & soil-rut track system with real-time terrain deformation hooks.
 * Renders all 4 wheels' tracks in a single zero-allocation ring-buffer draw call with polygonOffset.
 */
export function createTireTrackSystem(textures: ForestTextureLibrary): TireTrackSystem {
  const vertCount = MAX_SEGMENTS * 4;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  const meta = new Float32Array(vertCount * 2); // x = birthTime, y = intensity
  const indices = new Uint16Array(MAX_SEGMENTS * 6);

  for (let i = 0; i < MAX_SEGMENTS; i++) {
    const v = i * 4;
    const k = i * 6;
    indices[k] = v;
    indices[k + 1] = v + 2;
    indices[k + 2] = v + 1;
    indices[k + 3] = v + 1;
    indices[k + 4] = v + 2;
    indices[k + 5] = v + 3;
    // Initialize dead far below ground
    meta[v * 2] = -999;
    meta[(v + 1) * 2] = -999;
    meta[(v + 2) * 2] = -999;
    meta[(v + 3) * 2] = -999;
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const uvAttr = new THREE.BufferAttribute(uvs, 2);
  const colAttr = new THREE.BufferAttribute(colors, 3);
  const metaAttr = new THREE.BufferAttribute(meta, 2);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  uvAttr.setUsage(THREE.DynamicDrawUsage);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  metaAttr.setUsage(THREE.DynamicDrawUsage);

  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', uvAttr);
  geo.setAttribute('color', colAttr);
  geo.setAttribute('aMeta', metaAttr);
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 220);

  const uniforms = {
    uTime: { value: 0 },
    uMap: { value: textures.skidMarkMap },
    uLifetime: { value: TRACK_LIFETIME },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    vertexShader: `
      attribute vec2 aMeta;
      attribute vec3 color;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vBirth;
      varying float vIntensity;

      void main() {
        vUv = uv;
        vColor = color;
        vBirth = aMeta.x;
        vIntensity = aMeta.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform sampler2D uMap;
      uniform float uLifetime;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vBirth;
      varying float vIntensity;

      void main() {
        float age = uTime - vBirth;
        if (age < 0.0 || age > uLifetime || vIntensity <= 0.01) discard;

        // Smooth fade-out near end of track lifetime
        float fade = 1.0 - smoothstep(uLifetime * 0.55, uLifetime, age);
        float tread = texture2D(uMap, vUv).a;

        // Subtle raised displaced-soil berm highlight along the outer rut shoulders
        float edgeMask = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
        float berm = (smoothstep(0.02, 0.16, vUv.x) * (1.0 - smoothstep(0.16, 0.30, vUv.x)))
                   + (smoothstep(0.98, 0.84, vUv.x) * (1.0 - smoothstep(0.84, 0.70, vUv.x)));

        vec3 rutCol = mix(vColor, vColor * 1.38 + vec3(0.06, 0.05, 0.03), berm * 0.45);
        float alpha = clamp((tread * 0.78 + berm * 0.24) * vIntensity * fade * edgeMask, 0.0, 0.88);
        if (alpha < 0.015) discard;

        gl_FragColor = vec4(rutCol, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;

  // Match the 4 off-road wheel contact footprints of the Hero 4x4 SUV
  const wheels: WheelTracker[] = [
    { localX: -0.96, localZ: -1.35, isRear: false, hasPrev: false, prevX: 0, prevY: 0, prevZ: 0, prevRightX: 1, prevRightZ: 0, uvDist: 0 },
    { localX: 0.96, localZ: -1.35, isRear: false, hasPrev: false, prevX: 0, prevY: 0, prevZ: 0, prevRightX: 1, prevRightZ: 0, uvDist: 0 },
    { localX: -0.96, localZ: 1.38, isRear: true, hasPrev: false, prevX: 0, prevY: 0, prevZ: 0, prevRightX: 1, prevRightZ: 0, uvDist: 0 },
    { localX: 0.96, localZ: 1.38, isRear: true, hasPrev: false, prevX: 0, prevY: 0, prevZ: 0, prevRightX: 1, prevRightZ: 0, uvDist: 0 },
  ];

  let cursor = 0;

  const writeQuad = (
    x0: number,
    y0: number,
    z0: number,
    rx0: number,
    rz0: number,
    x1: number,
    y1: number,
    z1: number,
    rx1: number,
    rz1: number,
    halfW: number,
    u0: number,
    u1: number,
    birthTime: number,
    intensity: number,
    r: number,
    g: number,
    b: number,
  ) => {
    const v = cursor * 4;
    cursor = (cursor + 1) % MAX_SEGMENTS;

    // 4 corners: p0L, p0R, p1L, p1R
    const pIdx = v * 3;
    positions[pIdx] = x0 - rx0 * halfW;
    positions[pIdx + 1] = y0;
    positions[pIdx + 2] = z0 - rz0 * halfW;

    positions[pIdx + 3] = x0 + rx0 * halfW;
    positions[pIdx + 4] = y0;
    positions[pIdx + 5] = z0 + rz0 * halfW;

    positions[pIdx + 6] = x1 - rx1 * halfW;
    positions[pIdx + 7] = y1;
    positions[pIdx + 8] = z1 - rz1 * halfW;

    positions[pIdx + 9] = x1 + rx1 * halfW;
    positions[pIdx + 10] = y1;
    positions[pIdx + 11] = z1 + rz1 * halfW;

    const uIdx = v * 2;
    uvs[uIdx] = 0;
    uvs[uIdx + 1] = u0;
    uvs[uIdx + 2] = 1;
    uvs[uIdx + 3] = u0;
    uvs[uIdx + 4] = 0;
    uvs[uIdx + 5] = u1;
    uvs[uIdx + 6] = 1;
    uvs[uIdx + 7] = u1;

    for (let k = 0; k < 4; k++) {
      const cIdx = (v + k) * 3;
      colors[cIdx] = r;
      colors[cIdx + 1] = g;
      colors[cIdx + 2] = b;
      const mIdx = (v + k) * 2;
      meta[mIdx] = birthTime;
      meta[mIdx + 1] = intensity;
    }

    posAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    metaAttr.needsUpdate = true;
  };

  const update = (
    elapsed: number,
    car: CarPhysicsState,
    isSnow: boolean,
    isRain: boolean,
    deformTerrainAt?: (x: number, z: number, depth: number, radius: number, soilMix: number) => void,
  ) => {
    uniforms.uTime.value = elapsed;

    const absSpeed = Math.abs(car.speed);
    const cosH = Math.cos(car.heading);
    const sinH = Math.sin(car.heading);

    // Local +X -> world (cosH, -sinH), local +Z -> world (sinH, cosH)
    const rightX = cosH;
    const rightZ = -sinH;
    const backX = sinH;
    const backZ = cosH;

    const isSoftSurface = car.surface === 'grass' || car.surface === 'trail';
    const heavySlip = car.wheelSlip;
    const shouldLeaveMark =
      !car.isAirborne &&
      absSpeed > 1.2 &&
      ((isSoftSurface && (heavySlip > 0.16 || absSpeed > 8.5 || isSnow || isRain)) ||
        (car.surface === 'bridge' && heavySlip > 0.48));

    if (!shouldLeaveMark) {
      for (let i = 0; i < wheels.length; i++) {
        wheels[i].hasPrev = false;
      }
      return;
    }

    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i];
      // World contact point of this wheel
      const wx = car.x + rightX * w.localX + backX * w.localZ;
      const wz = car.z + rightZ * w.localX + backZ * w.localZ;
      const gInfo = groundInfoAt(wx, wz);

      if (gInfo.surface === 'water') {
        w.hasPrev = false;
        continue;
      }

      groundNormalAt(wx, wz, _nrm);
      const wy = gInfo.height + 0.045;

      if (!w.hasPrev) {
        w.prevX = wx;
        w.prevY = wy;
        w.prevZ = wz;
        w.prevRightX = rightX;
        w.prevRightZ = rightZ;
        w.hasPrev = true;
        continue;
      }

      const dx = wx - w.prevX;
      const dz = wz - w.prevZ;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 0.36) continue;
      if (segLen > 3.5) {
        // Teleported or large jump; restart ribbon cleanly
        w.prevX = wx;
        w.prevY = wy;
        w.prevZ = wz;
        w.prevRightX = rightX;
        w.prevRightZ = rightZ;
        continue;
      }

      // Compute perpendicular direction to actual wheel travel so drifting makes wide diagonal skids!
      const travelX = dx / segLen;
      const travelZ = dz / segLen;
      const perpX = -travelZ;
      const perpZ = travelX;

      const isFarm = getFarmPlotAt(wx, wz, 0.5) !== null;
      const slipBoost = w.isRear ? heavySlip : heavySlip * 0.85;
      const baseIntensity =
        gInfo.surface === 'bridge'
          ? slipBoost * 0.45
          : isFarm
            ? Math.max(0.55, slipBoost * 0.96)
            : gInfo.surface === 'trail'
              ? Math.max(0.24, slipBoost * 0.94)
              : Math.max(0.28, slipBoost * 0.92);

      // Surface-authentic mud/dirt/snow/rubber skid color
      let r = 0.24;
      let g = 0.17;
      let b = 0.11;
      if (gInfo.surface === 'bridge') {
        r = 0.12;
        g = 0.11;
        b = 0.1;
      } else if (isSnow) {
        r = 0.46;
        g = 0.5;
        b = 0.55;
      } else if (isFarm || isRain) {
        r = 0.17;
        g = 0.11;
        b = 0.07;
      } else if (gInfo.surface === 'grass') {
        r = 0.21;
        g = 0.19;
        b = 0.11;
      }

      const halfW = 0.23 + slipBoost * 0.09;
      const nextUv = w.uvDist + segLen * 0.85;

      writeQuad(
        w.prevX,
        w.prevY,
        w.prevZ,
        w.prevRightX,
        w.prevRightZ,
        wx,
        wy,
        wz,
        perpX,
        perpZ,
        halfW,
        w.uvDist,
        nextUv,
        elapsed,
        baseIntensity,
        r,
        g,
        b,
      );

      // Real-time terrain vertex deformation on soft dirt / grass / farm soil under heavy accel, braking, or drift!
      if (
        deformTerrainAt &&
        gInfo.surface !== 'bridge' &&
        (slipBoost > 0.24 || isFarm || isRain)
      ) {
        const deformDepth = (0.045 + slipBoost * 0.11) * (isFarm || isRain ? 1.25 : 1.0);
        const soilMix = Math.min(0.85, 0.22 + slipBoost * 0.65);
        deformTerrainAt(wx, wz, deformDepth, 1.85, soilMix);
      }

      w.prevX = wx;
      w.prevY = wy;
      w.prevZ = wz;
      w.prevRightX = perpX;
      w.prevRightZ = perpZ;
      w.uvDist = nextUv;
    }
  };

  const clear = () => {
    for (let i = 0; i < vertCount; i++) {
      meta[i * 2] = -999;
      meta[i * 2 + 1] = 0;
    }
    metaAttr.needsUpdate = true;
    for (let i = 0; i < wheels.length; i++) {
      wheels[i].hasPrev = false;
    }
  };

  return {
    mesh,
    update,
    clear,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
