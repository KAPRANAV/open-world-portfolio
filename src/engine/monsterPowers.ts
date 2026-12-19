import * as THREE from 'three';
import { WORLD_PLAY_RADIUS } from './terrain';

export type MonsterPowerPhase = 'idle' | 'charge' | 'active' | 'detonate' | 'cooldown';
export type KuramaPowerKind = 'bijudama' | 'blast' | 'roar';

const _fwd = new THREE.Vector3();
const _mouthPos = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _beamDir = new THREE.Vector3();
const _midPos = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _quat = new THREE.Quaternion();
const _dummy = new THREE.Object3D();

const VOLUMETRIC_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

// Volumetric plasma/chakra beam: soft Fresnel edge falloff + fast scrolling energy filaments
const BEAM_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColorInner;
  uniform vec3 uColorOuter;
  uniform float uSpeed;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec3 n = normalize(vNormalView);
    vec3 v = normalize(vViewPos);
    // Soft volumetric falloff toward silhouette edges
    float edge = pow(abs(dot(n, v)), 1.65);

    // Scrolling turbulent plasma veins along beam length (vUv.y)
    float flow1 = noise(vec2(vUv.x * 8.0, vUv.y * 10.0 - uTime * uSpeed));
    float flow2 = noise(vec2(vUv.x * 16.0 + 3.1, vUv.y * 20.0 - uTime * uSpeed * 1.45));
    float streaks = 0.55 + 0.45 * (flow1 * 0.65 + flow2 * 0.35);

    // Softly feather mouth & impact caps
    float endFade = smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.92, vUv.y);

    vec3 col = mix(uColorOuter, uColorInner, pow(edge, 1.4) * streaks);
    float alpha = edge * streaks * endFade * uOpacity;
    gl_FragColor = vec4(col * 1.35, alpha);
  }
`;

// Volumetric swirling energy orb / detonation dome with soft edge falloff
const ORB_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColorCore;
  uniform vec3 uColorRim;
  uniform float uRimPower;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec3 n = normalize(vNormalView);
    vec3 v = normalize(vViewPos);
    float facing = abs(dot(n, v));
    float softEdge = smoothstep(0.0, 0.45, facing);

    float swirl = noise(vec2(vUv.x * 10.0 + uTime * 2.4, vUv.y * 10.0 - uTime * 1.8));
    float swirl2 = noise(vec2(vUv.x * 18.0 - uTime * 3.1, vUv.y * 16.0 + uTime * 2.1));
    float energy = swirl * 0.6 + swirl2 * 0.4;

    float coreMask = pow(facing, uRimPower);
    vec3 col = mix(uColorRim, uColorCore, coreMask * (0.65 + 0.35 * energy));
    float alpha = softEdge * (0.55 + 0.45 * energy) * uOpacity;
    gl_FragColor = vec4(col * 1.3, alpha);
  }
`;

// Feathered ground shockwave / scorch disc shader (no hard circular edge)
const RADIAL_DISC_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;
  uniform float uIsRing;
  varying vec2 vUv;

  void main() {
    vec2 c = vUv - vec2(0.5);
    float r = length(c) * 2.0; // 0 at center, 1 at edge
    if (r > 1.0) discard;

    float ripple = 0.85 + 0.15 * sin(r * 18.0 - uTime * 10.0);
    float mask;
    if (uIsRing > 0.5) {
      // Smooth bell-curve ring around r = 0.78
      float d = abs(r - 0.78) / 0.22;
      mask = exp(-d * d * 3.2);
    } else {
      // Smooth Gaussian ground scorch/flare
      mask = exp(-r * r * 3.4);
    }
    gl_FragColor = vec4(uColor * (1.25 * ripple), mask * uOpacity);
  }
`;

function createBeamMaterial(
  colorInner: number,
  colorOuter: number,
  opacity: number,
  speed: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VOLUMETRIC_VERT,
    fragmentShader: BEAM_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uColorInner: { value: new THREE.Color(colorInner) },
      uColorOuter: { value: new THREE.Color(colorOuter) },
      uSpeed: { value: speed },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function createOrbMaterial(
  colorCore: number,
  colorRim: number,
  opacity: number,
  rimPower = 1.6,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VOLUMETRIC_VERT,
    fragmentShader: ORB_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uColorCore: { value: new THREE.Color(colorCore) },
      uColorRim: { value: new THREE.Color(colorRim) },
      uRimPower: { value: rimPower },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function createRadialDiscMaterial(color: number, opacity: number, isRing: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VOLUMETRIC_VERT,
    fragmentShader: RADIAL_DISC_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uColor: { value: new THREE.Color(color) },
      uIsRing: { value: isRing ? 1.0 : 0.0 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function findBoneByPriority(modelRoot: THREE.Object3D, hints: string[]): THREE.Object3D | null {
  for (const h of hints) {
    let found: THREE.Object3D | null = null;
    modelRoot.traverse((obj) => {
      if (found) return;
      if ((obj as THREE.Bone).isBone || obj.type === 'Bone') {
        if (obj.name.toLowerCase().includes(h)) {
          found = obj;
        }
      }
    });
    if (found) return found;
  }
  return null;
}

function findGodzillaMouthBone(modelRoot: THREE.Object3D): THREE.Object3D | null {
  const named = findBoneByPriority(modelRoot, [
    'bone.011_end_019',
    'bone.011_018',
    'bone.011_end',
    'jaw',
    'mouth',
    'head',
  ]);
  if (named) return named;

  modelRoot.updateMatrixWorld(true);
  let best: THREE.Object3D | null = null;
  let bestY = -Infinity;
  const tmp = new THREE.Vector3();
  modelRoot.traverse((obj) => {
    if ((obj as THREE.Bone).isBone || obj.type === 'Bone') {
      obj.getWorldPosition(tmp);
      if (tmp.y > bestY) {
        bestY = tmp.y;
        best = obj;
      }
    }
  });
  return best;
}

function orientBeamBetween(
  mesh: THREE.Object3D,
  start: THREE.Vector3,
  end: THREE.Vector3,
  radiusScale: number,
): number {
  _beamDir.subVectors(end, start);
  const len = Math.max(_beamDir.length(), 0.1);
  _beamDir.divideScalar(len);
  _midPos.addVectors(start, end).multiplyScalar(0.5);
  mesh.position.copy(_midPos);
  _quat.setFromUnitVectors(_up, _beamDir);
  mesh.quaternion.copy(_quat);
  mesh.scale.set(radiusScale, len, radiusScale);
  return len;
}

interface SparkSlot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
}

/**
 * Volumetric Atomic Breath VFX for Godzilla:
 * - Dorsal spine & mouth electric cyan-blue volumetric charge
 * - Multi-layered volumetric Fresnel + flowing turbulence plasma beam
 * - Soft feathered ground scorch, expanding shockwave & plasma sparks
 */
export class GodzillaPowerController {
  public readonly group = new THREE.Group();
  public phase: MonsterPowerPhase = 'idle';
  private phaseTimer = 0;
  private cooldownTimer = 11.0;
  private mouthBone: THREE.Object3D | null = null;
  private disposables: { dispose: () => void }[] = [];

  private chargeCore: THREE.Mesh;
  private chargeHalo: THREE.Mesh;
  private dorsalGlows: THREE.Mesh[] = [];
  private beamCore: THREE.Mesh;
  private beamMid: THREE.Mesh;
  private beamOuter: THREE.Mesh;
  private beamRings: THREE.Mesh[] = [];
  private impactCore: THREE.Mesh;
  private impactScorch: THREE.Mesh;
  private shockRing: THREE.Mesh;
  private light: THREE.PointLight;
  private impactLight: THREE.PointLight;

  private sparkMesh: THREE.InstancedMesh;
  private sparks: SparkSlot[] = [];

  constructor(modelRoot: THREE.Object3D, parentScene: THREE.Group) {
    this.mouthBone = findGodzillaMouthBone(modelRoot);
    this.group.visible = false;
    parentScene.add(this.group);

    const track = <T extends { dispose: () => void }>(d: T): T => {
      this.disposables.push(d);
      return d;
    };

    const sphereGeo = track(new THREE.SphereGeometry(1, 20, 14));
    this.chargeCore = new THREE.Mesh(
      sphereGeo,
      track(createOrbMaterial(0xffffff, 0x38bdf8, 0.95, 1.4)),
    );
    this.chargeHalo = new THREE.Mesh(
      sphereGeo,
      track(createOrbMaterial(0x38bdf8, 0x0284c7, 0.6, 2.2)),
    );
    this.group.add(this.chargeCore, this.chargeHalo);

    for (let i = 0; i < 4; i++) {
      const dg = new THREE.Mesh(
        sphereGeo,
        track(createOrbMaterial(0xbae6fd, 0x0ea5e9, 0.0, 2.0)),
      );
      dg.scale.setScalar(2.8 - i * 0.3);
      this.dorsalGlows.push(dg);
      this.group.add(dg);
    }

    const cylGeo = track(new THREE.CylinderGeometry(0.85, 1.25, 1, 20, 1, true));
    this.beamCore = new THREE.Mesh(
      cylGeo,
      track(createBeamMaterial(0xf0fdff, 0x38bdf8, 0.95, 7.5)),
    );
    this.beamMid = new THREE.Mesh(
      cylGeo,
      track(createBeamMaterial(0x38bdf8, 0x0284c7, 0.65, 5.5)),
    );
    this.beamOuter = new THREE.Mesh(
      cylGeo,
      track(createBeamMaterial(0x0ea5e9, 0x1d4ed8, 0.35, 4.0)),
    );
    this.group.add(this.beamCore, this.beamMid, this.beamOuter);

    const torusGeo = track(new THREE.TorusGeometry(1, 0.14, 10, 28));
    const ringMat = track(createOrbMaterial(0xe0f2fe, 0x00bfff, 0.65, 1.5));
    for (let i = 0; i < 5; i++) {
      const r = new THREE.Mesh(torusGeo, ringMat);
      this.beamRings.push(r);
      this.group.add(r);
    }

    this.impactCore = new THREE.Mesh(
      sphereGeo,
      track(createOrbMaterial(0xe0f7ff, 0x00bfff, 0.85, 1.8)),
    );
    const planeGeo = track(new THREE.PlaneGeometry(2, 2)).rotateX(-Math.PI / 2);
    this.impactScorch = new THREE.Mesh(
      planeGeo,
      track(createRadialDiscMaterial(0x0ea5e9, 0.72, false)),
    );
    this.shockRing = new THREE.Mesh(
      planeGeo,
      track(createRadialDiscMaterial(0x67e8f9, 0.85, true)),
    );
    this.group.add(this.impactCore, this.impactScorch, this.shockRing);

    this.light = new THREE.PointLight(0x00d4ff, 0, 95, 1.6);
    this.impactLight = new THREE.PointLight(0x38bdf8, 0, 110, 1.5);
    this.group.add(this.light, this.impactLight);

    const sparkGeo = track(new THREE.DodecahedronGeometry(0.45, 0));
    const sparkMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.sparkMesh = track(new THREE.InstancedMesh(sparkGeo, sparkMat, 28));
    this.sparkMesh.frustumCulled = false;
    for (let i = 0; i < 28; i++) {
      this.sparks.push({ x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 1 });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.sparkMesh);
  }

  public isBusy(): boolean {
    return this.phase !== 'idle';
  }

  public trigger(): void {
    if (this.phase !== 'idle') return;
    this.phase = 'charge';
    this.phaseTimer = 1.45;
    this.group.visible = true;
  }

  public tickState(dt: number, elapsed: number, actorX: number, hornNearby: boolean): boolean {
    if (this.phase === 'idle') {
      this.cooldownTimer -= dt * (hornNearby ? 2.8 : 1.0);
      if (this.cooldownTimer <= 0) {
        this.trigger();
        this.cooldownTimer = 15.0 + ((Math.abs(actorX) * 0.13 + elapsed) % 6.0);
        return true;
      }
      return false;
    }
    return true;
  }

  public updateVisuals(
    dt: number,
    elapsed: number,
    actorX: number,
    actorZ: number,
    groundY: number,
    heading: number,
    actorRoot: THREE.Object3D,
    clashTarget?: THREE.Vector3,
  ): void {
    if (this.phase === 'idle') return;

    actorRoot.updateMatrixWorld(true);
    _fwd.set(-Math.sin(heading), 0, -Math.cos(heading)).normalize();

    if (this.mouthBone) {
      this.mouthBone.getWorldPosition(_mouthPos);
      _mouthPos.addScaledVector(_fwd, 0.9);
      _mouthPos.y -= 2.6;
    } else {
      _mouthPos.set(actorX + _fwd.x * 11.5, groundY + 32.0, actorZ + _fwd.z * 11.5);
    }

    if (clashTarget) {
      _targetPos.copy(clashTarget);
    } else {
      _targetPos.set(
        _mouthPos.x + _fwd.x * 68,
        groundY + 0.15,
        _mouthPos.z + _fwd.z * 68,
      );
      const minSafeR = WORLD_PLAY_RADIUS + 14;
      const tr = Math.hypot(_targetPos.x, _targetPos.z) || 1;
      if (tr < minSafeR) {
        _targetPos.x = (_targetPos.x / tr) * minSafeR;
        _targetPos.z = (_targetPos.z / tr) * minSafeR;
      }
    }

    // Update shader clocks
    (this.chargeCore.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    (this.chargeHalo.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    (this.beamCore.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    (this.beamMid.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    (this.beamOuter.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    (this.impactCore.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    (this.impactScorch.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    (this.shockRing.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;

    this.phaseTimer -= dt;

    if (this.phase === 'charge') {
      const p = 1 - THREE.MathUtils.clamp(this.phaseTimer / 1.45, 0, 1);
      const pulse = 1 + Math.sin(elapsed * 26) * 0.14;

      this.chargeCore.visible = true;
      this.chargeHalo.visible = true;
      this.chargeCore.position.copy(_mouthPos);
      this.chargeHalo.position.copy(_mouthPos);
      this.chargeCore.scale.setScalar((0.6 + p * 2.1) * pulse);
      this.chargeHalo.scale.setScalar((1.5 + p * 4.5) * pulse);
      (this.chargeCore.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.95;
      (this.chargeHalo.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.65;
      this.light.position.copy(_mouthPos);
      this.light.intensity = p * 38;
      this.impactLight.intensity = 0;

      for (let i = 0; i < this.dorsalGlows.length; i++) {
        const dg = this.dorsalGlows[i];
        const wave = THREE.MathUtils.clamp(p * 1.4 - (3 - i) * 0.18, 0, 1);
        dg.visible = wave > 0.02;
        dg.position.set(
          _mouthPos.x - _fwd.x * (7 + (3 - i) * 4.2),
          groundY + 14 + i * 5.2,
          _mouthPos.z - _fwd.z * (7 + (3 - i) * 4.2),
        );
        const dMat = dg.material as THREE.ShaderMaterial;
        dMat.uniforms.uTime.value = elapsed;
        dMat.uniforms.uOpacity.value = wave * 0.72;
      }

      this.beamCore.visible = false;
      this.beamMid.visible = false;
      this.beamOuter.visible = false;
      this.impactCore.visible = false;
      this.impactScorch.visible = false;
      this.shockRing.visible = false;
      for (const r of this.beamRings) r.visible = false;

      if (this.phaseTimer <= 0) {
        this.phase = 'active';
        this.phaseTimer = 2.9;
      }
    } else if (this.phase === 'active') {
      const p = 1 - THREE.MathUtils.clamp(this.phaseTimer / 2.9, 0, 1);
      const flicker = 1 + Math.sin(elapsed * 42) * 0.1 + Math.cos(elapsed * 29) * 0.07;

      this.chargeCore.visible = true;
      this.chargeHalo.visible = true;
      this.chargeCore.position.copy(_mouthPos);
      this.chargeHalo.position.copy(_mouthPos);
      this.chargeCore.scale.setScalar(2.6 * flicker);
      this.chargeHalo.scale.setScalar(5.5 * flicker);

      for (let i = 0; i < this.dorsalGlows.length; i++) {
        const dg = this.dorsalGlows[i];
        dg.visible = true;
        dg.position.set(
          _mouthPos.x - _fwd.x * (7 + (3 - i) * 4.2),
          groundY + 14 + i * 5.2,
          _mouthPos.z - _fwd.z * (7 + (3 - i) * 4.2),
        );
        const dMat = dg.material as THREE.ShaderMaterial;
        dMat.uniforms.uTime.value = elapsed;
        dMat.uniforms.uOpacity.value = 0.6 + Math.sin(elapsed * 18 + i) * 0.2;
      }

      this.beamCore.visible = true;
      this.beamMid.visible = true;
      this.beamOuter.visible = true;
      orientBeamBetween(this.beamCore, _mouthPos, _targetPos, 1.45 * flicker);
      orientBeamBetween(this.beamMid, _mouthPos, _targetPos, 2.95 * flicker);
      orientBeamBetween(this.beamOuter, _mouthPos, _targetPos, 4.9 * flicker);

      _beamDir.subVectors(_targetPos, _mouthPos).normalize();
      _quat.setFromUnitVectors(_zAxis, _beamDir);
      for (let i = 0; i < this.beamRings.length; i++) {
        const r = this.beamRings[i];
        r.visible = true;
        const tRing = (elapsed * 2.4 + i / this.beamRings.length) % 1;
        r.position.lerpVectors(_mouthPos, _targetPos, tRing);
        r.quaternion.copy(_quat);
        r.scale.setScalar(2.3 + Math.sin(tRing * Math.PI) * 1.5);
      }

      this.impactCore.visible = true;
      this.impactScorch.visible = true;
      this.shockRing.visible = true;
      this.impactCore.position.copy(_targetPos);
      this.impactCore.scale.setScalar(6.2 * flicker);
      this.impactScorch.position.set(_targetPos.x, groundY + 0.08, _targetPos.z);
      this.impactScorch.scale.setScalar(13.5 * flicker);

      const shockT = (elapsed * 1.35) % 1;
      this.shockRing.position.set(_targetPos.x, groundY + 0.12, _targetPos.z);
      this.shockRing.scale.setScalar(4 + shockT * 28);
      (this.shockRing.material as THREE.ShaderMaterial).uniforms.uOpacity.value = (1 - shockT) * 0.85;

      this.light.position.copy(_mouthPos);
      this.light.intensity = 42 * flicker;
      this.impactLight.position.set(_targetPos.x, groundY + 4.5, _targetPos.z);
      this.impactLight.intensity = 52 * flicker;

      this.updateSparks(dt, _targetPos.x, groundY + 0.4, _targetPos.z, true);

      if (this.phaseTimer <= 0 || p >= 1) {
        this.phase = 'cooldown';
        this.phaseTimer = 0.7;
      }
    } else if (this.phase === 'cooldown') {
      const fade = THREE.MathUtils.clamp(this.phaseTimer / 0.7, 0, 1);
      this.beamCore.visible = false;
      this.beamMid.visible = false;
      this.beamOuter.visible = false;
      this.shockRing.visible = false;
      for (const r of this.beamRings) r.visible = false;
      for (const dg of this.dorsalGlows) {
        (dg.material as THREE.ShaderMaterial).uniforms.uOpacity.value = fade * 0.4;
      }
      (this.chargeCore.material as THREE.ShaderMaterial).uniforms.uOpacity.value = fade * 0.9;
      (this.chargeHalo.material as THREE.ShaderMaterial).uniforms.uOpacity.value = fade * 0.6;
      this.chargeCore.scale.setScalar(2.0 * fade);
      this.chargeHalo.scale.setScalar(4.0 * fade);
      this.impactCore.scale.setScalar(4.0 * fade);
      this.impactScorch.scale.setScalar(10.0 * fade);
      this.light.intensity = 24 * fade;
      this.impactLight.intensity = 28 * fade;
      this.updateSparks(dt, _targetPos.x, groundY + 0.4, _targetPos.z, false);

      if (this.phaseTimer <= 0) {
        this.phase = 'idle';
        this.group.visible = false;
      }
    }
  }

  private updateSparks(dt: number, ix: number, iy: number, iz: number, emit: boolean): void {
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (s.life <= 0) {
        if (emit && Math.random() < 0.45) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 6 + Math.random() * 16;
          s.x = ix + (Math.random() - 0.5) * 4;
          s.y = iy;
          s.z = iz + (Math.random() - 0.5) * 4;
          s.vx = Math.cos(ang) * spd;
          s.vy = 6 + Math.random() * 14;
          s.vz = Math.sin(ang) * spd;
          s.maxLife = 0.45 + Math.random() * 0.5;
          s.life = s.maxLife;
          s.size = 0.6 + Math.random() * 1.1;
        }
      } else {
        s.life -= dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        s.vy -= 18 * dt;
      }

      if (s.life > 0) {
        const k = s.life / s.maxLife;
        _dummy.position.set(s.x, s.y, s.z);
        _dummy.scale.setScalar(s.size * k);
      } else {
        _dummy.position.set(0, -60, 0);
        _dummy.scale.setScalar(0.001);
      }
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
  }

  public getMouthWorldPos(
    actorX: number,
    actorZ: number,
    groundY: number,
    heading: number,
    actorRoot: THREE.Object3D,
    out: THREE.Vector3,
  ): THREE.Vector3 {
    actorRoot.updateMatrixWorld(true);
    _fwd.set(-Math.sin(heading), 0, -Math.cos(heading)).normalize();
    if (this.mouthBone) {
      this.mouthBone.getWorldPosition(out);
      out.addScaledVector(_fwd, 0.9);
      out.y -= 2.6;
    } else {
      out.set(actorX + _fwd.x * 11.5, groundY + 32.0, actorZ + _fwd.z * 11.5);
    }
    return out;
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}

/**
 * Volumetric Powers for Kurama (Nine-Tailed Fox):
 * 1. 'bijudama': Condensed dark-violet Tailed Beast Ball -> launch -> high-yield blast dome + shockwaves
 * 2. 'blast': Volumetric continuous crimson-gold chakra beam from mouth
 * 3. 'roar': Feathered concentric shockwave rings & radial ground burst
 */
export class KuramaPowerController {
  public readonly group = new THREE.Group();
  public phase: MonsterPowerPhase = 'idle';
  public currentPower: KuramaPowerKind = 'bijudama';
  private powerIndex = 0;
  private phaseTimer = 0;
  private cooldownTimer = 8.5;
  private mouthBone: THREE.Object3D | null = null;
  private disposables: { dispose: () => void }[] = [];

  private orbStart = new THREE.Vector3();
  private orbTarget = new THREE.Vector3();
  private orbPos = new THREE.Vector3();

  private bijuCore: THREE.Mesh;
  private bijuShell: THREE.Mesh;
  private bijuAura: THREE.Mesh;
  private detonateDome: THREE.Mesh;
  private detonateCore: THREE.Mesh;
  private detonatePillar: THREE.Mesh;

  private beamCore: THREE.Mesh;
  private beamOuter: THREE.Mesh;
  private beamRings: THREE.Mesh[] = [];
  private shockRings: THREE.Mesh[] = [];
  private light: THREE.PointLight;

  private sparkMesh: THREE.InstancedMesh;
  private sparks: SparkSlot[] = [];

  constructor(modelRoot: THREE.Object3D, parentScene: THREE.Group) {
    this.mouthBone = findBoneByPriority(modelRoot, ['mouth_end_071', 'mouth_032', 'mouth', 'jaw', 'head_028', 'head']);
    this.group.visible = false;
    parentScene.add(this.group);

    const track = <T extends { dispose: () => void }>(d: T): T => {
      this.disposables.push(d);
      return d;
    };

    const sphereGeo = track(new THREE.SphereGeometry(1, 22, 16));
    this.bijuCore = new THREE.Mesh(
      sphereGeo,
      track(new THREE.MeshBasicMaterial({ color: 0x12011f })),
    );
    this.bijuShell = new THREE.Mesh(
      sphereGeo,
      track(createOrbMaterial(0xc084fc, 0x7e22ce, 0.78, 1.8)),
    );
    this.bijuAura = new THREE.Mesh(
      sphereGeo,
      track(createOrbMaterial(0xfb923c, 0xc026d3, 0.55, 2.2)),
    );
    this.group.add(this.bijuCore, this.bijuShell, this.bijuAura);

    this.detonateCore = new THREE.Mesh(
      sphereGeo,
      track(createOrbMaterial(0xfff7ed, 0xf97316, 0.92, 1.4)),
    );
    this.detonateDome = new THREE.Mesh(
      sphereGeo,
      track(createOrbMaterial(0xd946ef, 0x7e22ce, 0.65, 2.0)),
    );
    const cylGeo = track(new THREE.CylinderGeometry(0.85, 1.35, 1, 20, 1, true));
    this.detonatePillar = new THREE.Mesh(
      cylGeo,
      track(createBeamMaterial(0xfdba74, 0xc026d3, 0.55, 4.5)),
    );
    this.group.add(this.detonateCore, this.detonateDome, this.detonatePillar);

    this.beamCore = new THREE.Mesh(
      cylGeo,
      track(createBeamMaterial(0xffedd5, 0xf97316, 0.95, 7.5)),
    );
    this.beamOuter = new THREE.Mesh(
      cylGeo,
      track(createBeamMaterial(0xea580c, 0x9333ea, 0.55, 5.2)),
    );
    this.group.add(this.beamCore, this.beamOuter);

    const torusGeo = track(new THREE.TorusGeometry(1, 0.14, 10, 28));
    const beamRingMat = track(createOrbMaterial(0xfde68a, 0xc084fc, 0.72, 1.5));
    for (let i = 0; i < 5; i++) {
      const r = new THREE.Mesh(torusGeo, beamRingMat);
      this.beamRings.push(r);
      this.group.add(r);
    }

    const planeGeo = track(new THREE.PlaneGeometry(2, 2)).rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const sr = new THREE.Mesh(
        planeGeo,
        track(createRadialDiscMaterial(i % 2 === 0 ? 0xf97316 : 0xd946ef, 0.85, true)),
      );
      this.shockRings.push(sr);
      this.group.add(sr);
    }

    this.light = new THREE.PointLight(0xf97316, 0, 125, 1.5);
    this.group.add(this.light);

    const sparkGeo = track(new THREE.DodecahedronGeometry(0.55, 0));
    const sparkMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xfb923c,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.sparkMesh = track(new THREE.InstancedMesh(sparkGeo, sparkMat, 32));
    this.sparkMesh.frustumCulled = false;
    for (let i = 0; i < 32; i++) {
      this.sparks.push({ x: 0, y: -60, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 1 });
      _dummy.position.set(0, -60, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.sparkMesh);
  }

  public isBusy(): boolean {
    return this.phase !== 'idle';
  }

  public trigger(kind?: KuramaPowerKind): void {
    if (this.phase !== 'idle') return;
    const sequence: KuramaPowerKind[] = ['bijudama', 'blast', 'roar'];
    this.currentPower = kind ?? sequence[this.powerIndex % sequence.length];
    this.powerIndex++;
    this.phase = 'charge';
    this.phaseTimer = this.currentPower === 'roar' ? 0.7 : this.currentPower === 'blast' ? 1.1 : 1.6;
    this.group.visible = true;
  }

  private hideAllMeshes(): void {
    this.bijuCore.visible = false;
    this.bijuShell.visible = false;
    this.bijuAura.visible = false;
    this.detonateCore.visible = false;
    this.detonateDome.visible = false;
    this.detonatePillar.visible = false;
    this.beamCore.visible = false;
    this.beamOuter.visible = false;
    for (const r of this.beamRings) r.visible = false;
    for (const sr of this.shockRings) sr.visible = false;
  }

  public tickState(dt: number, elapsed: number, actorZ: number, hornNearby: boolean): boolean {
    if (this.phase === 'idle') {
      this.cooldownTimer -= dt * (hornNearby ? 2.8 : 1.0);
      if (this.cooldownTimer <= 0) {
        this.trigger();
        this.cooldownTimer = 13.0 + ((Math.abs(actorZ) * 0.11 + elapsed) % 5.0);
        return true;
      }
      return false;
    }
    return true;
  }

  public updateVisuals(
    dt: number,
    elapsed: number,
    actorX: number,
    actorZ: number,
    groundY: number,
    heading: number,
    actorRoot: THREE.Object3D,
    clashTarget?: THREE.Vector3,
  ): void {
    if (this.phase === 'idle') return;

    actorRoot.updateMatrixWorld(true);
    _fwd.set(-Math.sin(heading), 0, -Math.cos(heading)).normalize();
    if (this.mouthBone) {
      this.mouthBone.getWorldPosition(_mouthPos);
      _mouthPos.addScaledVector(_fwd, 2.2);
      _mouthPos.y -= 1.35;
    } else {
      _mouthPos.set(actorX + _fwd.x * 12.0, groundY + 18.5, actorZ + _fwd.z * 12.0);
    }

    (this.bijuShell.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    (this.bijuAura.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    (this.detonateCore.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    (this.detonateDome.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    (this.detonatePillar.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    (this.beamCore.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    (this.beamOuter.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    for (const sr of this.shockRings) {
      (sr.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    }

    this.phaseTimer -= dt;
    this.hideAllMeshes();

    if (this.currentPower === 'bijudama') {
      if (this.phase === 'charge') {
        const p = 1 - THREE.MathUtils.clamp(this.phaseTimer / 1.6, 0, 1);
        const pulse = 1 + Math.sin(elapsed * 28) * 0.12;
        const orbR = (1.2 + p * 4.2) * pulse;

        this.bijuCore.visible = true;
        this.bijuShell.visible = true;
        this.bijuAura.visible = true;
        this.bijuCore.position.copy(_mouthPos);
        this.bijuShell.position.copy(_mouthPos);
        this.bijuAura.position.copy(_mouthPos);
        this.bijuCore.scale.setScalar(orbR * 0.7);
        this.bijuShell.scale.setScalar(orbR);
        this.bijuAura.scale.setScalar(orbR * 1.42);
        (this.bijuShell.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.82;
        (this.bijuAura.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.6;

        this.light.color.setHex(0xa855f7);
        this.light.position.copy(_mouthPos);
        this.light.intensity = p * 36;
        this.updateSparks(dt, _mouthPos.x, _mouthPos.y, _mouthPos.z, true, true);

        if (this.phaseTimer <= 0) {
          this.orbStart.copy(_mouthPos);
          if (clashTarget) {
            this.orbTarget.copy(clashTarget);
          } else {
            this.orbTarget.set(
              _mouthPos.x + _fwd.x * 74,
              groundY + 1.2,
              _mouthPos.z + _fwd.z * 74,
            );
            const minSafeR = WORLD_PLAY_RADIUS + 16;
            const tr = Math.hypot(this.orbTarget.x, this.orbTarget.z) || 1;
            if (tr < minSafeR) {
              this.orbTarget.x = (this.orbTarget.x / tr) * minSafeR;
              this.orbTarget.z = (this.orbTarget.z / tr) * minSafeR;
            }
          }
          this.phase = 'active';
          this.phaseTimer = 0.75;
        }
      } else if (this.phase === 'active') {
        const t = 1 - THREE.MathUtils.clamp(this.phaseTimer / 0.75, 0, 1);
        this.orbPos.lerpVectors(this.orbStart, this.orbTarget, t);

        this.bijuCore.visible = true;
        this.bijuShell.visible = true;
        this.bijuAura.visible = true;
        this.bijuCore.position.copy(this.orbPos);
        this.bijuShell.position.copy(this.orbPos);
        this.bijuAura.position.copy(this.orbPos);
        this.bijuCore.scale.setScalar(3.5);
        this.bijuShell.scale.setScalar(5.0);
        this.bijuAura.scale.setScalar(7.0);

        this.light.color.setHex(0xc026d3);
        this.light.position.copy(this.orbPos);
        this.light.intensity = 45;
        this.updateSparks(dt, this.orbPos.x, this.orbPos.y, this.orbPos.z, true, false);

        if (this.phaseTimer <= 0) {
          this.phase = 'detonate';
          this.phaseTimer = 2.0;
        }
      } else if (this.phase === 'detonate') {
        const t = 1 - THREE.MathUtils.clamp(this.phaseTimer / 2.0, 0, 1);
        const expand = Math.sin(Math.min(t * 1.4, 1) * (Math.PI * 0.5));
        const fade = 1 - THREE.MathUtils.smoothstep(t, 0.45, 1.0);

        this.detonateCore.visible = true;
        this.detonateDome.visible = true;
        this.detonatePillar.visible = true;

        this.detonateCore.position.set(this.orbTarget.x, groundY + 2, this.orbTarget.z);
        this.detonateCore.scale.setScalar(4 + expand * 16);
        (this.detonateCore.material as THREE.ShaderMaterial).uniforms.uOpacity.value = fade * 0.92;

        this.detonateDome.position.set(this.orbTarget.x, groundY + 1, this.orbTarget.z);
        this.detonateDome.scale.setScalar(6 + expand * 34);
        (this.detonateDome.material as THREE.ShaderMaterial).uniforms.uOpacity.value = fade * 0.68;

        this.detonatePillar.position.set(this.orbTarget.x, groundY + 22 * expand, this.orbTarget.z);
        this.detonatePillar.scale.set(6 + expand * 7, 44 * expand + 2, 6 + expand * 7);
        (this.detonatePillar.material as THREE.ShaderMaterial).uniforms.uOpacity.value = fade * 0.55;

        for (let i = 0; i < 3; i++) {
          const sr = this.shockRings[i];
          sr.visible = true;
          const st = THREE.MathUtils.clamp((t - i * 0.12) / 0.75, 0, 1);
          sr.position.set(this.orbTarget.x, groundY + 0.15 + i * 0.1, this.orbTarget.z);
          sr.scale.setScalar(5 + st * 58);
          (sr.material as THREE.ShaderMaterial).uniforms.uOpacity.value = (1 - st) * 0.9;
        }

        this.light.color.setHex(0xf97316);
        this.light.position.set(this.orbTarget.x, groundY + 12, this.orbTarget.z);
        this.light.intensity = 65 * fade;
        this.updateSparks(dt, this.orbTarget.x, groundY + 2, this.orbTarget.z, t < 0.45, false);

        if (this.phaseTimer <= 0) {
          this.phase = 'idle';
          this.group.visible = false;
        }
      }
    } else if (this.currentPower === 'blast') {
      if (clashTarget) {
        _targetPos.copy(clashTarget);
      } else {
        _targetPos.set(_mouthPos.x + _fwd.x * 74, groundY + 0.2, _mouthPos.z + _fwd.z * 74);
        const minSafeR = WORLD_PLAY_RADIUS + 16;
        const tr = Math.hypot(_targetPos.x, _targetPos.z) || 1;
        if (tr < minSafeR) {
          _targetPos.x = (_targetPos.x / tr) * minSafeR;
          _targetPos.z = (_targetPos.z / tr) * minSafeR;
        }
      }
      if (this.phase === 'charge') {
        const p = 1 - THREE.MathUtils.clamp(this.phaseTimer / 1.1, 0, 1);
        this.bijuShell.visible = true;
        this.bijuAura.visible = true;
        this.bijuShell.position.copy(_mouthPos);
        this.bijuAura.position.copy(_mouthPos);
        this.bijuShell.scale.setScalar(1.2 + p * 2.8);
        this.bijuAura.scale.setScalar(2.0 + p * 4.5);
        this.light.color.setHex(0xf97316);
        this.light.position.copy(_mouthPos);
        this.light.intensity = p * 34;

        if (this.phaseTimer <= 0) {
          this.phase = 'active';
          this.phaseTimer = 2.7;
        }
      } else if (this.phase === 'active') {
        const flicker = 1 + Math.sin(elapsed * 38) * 0.12;
        this.bijuAura.visible = true;
        this.bijuAura.position.copy(_mouthPos);
        this.bijuAura.scale.setScalar(2.6 * flicker);

        this.beamCore.visible = true;
        this.beamOuter.visible = true;
        orientBeamBetween(this.beamCore, _mouthPos, _targetPos, 1.55 * flicker);
        orientBeamBetween(this.beamOuter, _mouthPos, _targetPos, 3.8 * flicker);

        _beamDir.subVectors(_targetPos, _mouthPos).normalize();
        _quat.setFromUnitVectors(_zAxis, _beamDir);
        for (let i = 0; i < this.beamRings.length; i++) {
          const r = this.beamRings[i];
          r.visible = true;
          const tRing = (elapsed * 2.6 + i / this.beamRings.length) % 1;
          r.position.lerpVectors(_mouthPos, _targetPos, tRing);
          r.quaternion.copy(_quat);
          r.scale.setScalar(2.5 + Math.sin(tRing * Math.PI) * 1.4);
        }

        const sr = this.shockRings[0];
        sr.visible = true;
        const st = (elapsed * 1.5) % 1;
        sr.position.set(_targetPos.x, groundY + 0.15, _targetPos.z);
        sr.scale.setScalar(4 + st * 26);
        (sr.material as THREE.ShaderMaterial).uniforms.uOpacity.value = (1 - st) * 0.85;

        this.detonateCore.visible = true;
        this.detonateCore.position.copy(_targetPos);
        this.detonateCore.scale.setScalar(5.5 * flicker);
        (this.detonateCore.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.85;

        this.light.color.setHex(0xea580c);
        this.light.position.set(_targetPos.x, groundY + 5, _targetPos.z);
        this.light.intensity = 48 * flicker;
        this.updateSparks(dt, _targetPos.x, groundY + 0.5, _targetPos.z, true, false);

        if (this.phaseTimer <= 0) {
          this.phase = 'idle';
          this.group.visible = false;
        }
      }
    } else if (this.currentPower === 'roar') {
      if (this.phase === 'charge') {
        const p = 1 - THREE.MathUtils.clamp(this.phaseTimer / 0.7, 0, 1);
        this.bijuAura.visible = true;
        this.bijuAura.position.set(actorX, groundY + 14, actorZ);
        this.bijuAura.scale.setScalar(4 + p * 8);
        this.light.color.setHex(0xfb923c);
        this.light.position.set(actorX, groundY + 16, actorZ);
        this.light.intensity = p * 35;

        if (this.phaseTimer <= 0) {
          this.phase = 'active';
          this.phaseTimer = 2.2;
        }
      } else if (this.phase === 'active') {
        const t = 1 - THREE.MathUtils.clamp(this.phaseTimer / 2.2, 0, 1);
        const fade = 1 - THREE.MathUtils.smoothstep(t, 0.5, 1.0);

        this.detonateDome.visible = true;
        this.detonateDome.position.set(actorX, groundY + 8, actorZ);
        this.detonateDome.scale.setScalar(10 + t * 65);
        (this.detonateDome.material as THREE.ShaderMaterial).uniforms.uOpacity.value = fade * 0.28;

        for (let i = 0; i < this.shockRings.length; i++) {
          const sr = this.shockRings[i];
          sr.visible = true;
          const st = THREE.MathUtils.clamp((t - i * 0.14) / 0.65, 0, 1);
          sr.position.set(actorX, groundY + 0.2 + i * 0.15, actorZ);
          sr.scale.setScalar(10 + st * 82);
          (sr.material as THREE.ShaderMaterial).uniforms.uOpacity.value = (1 - st) * 0.9;
        }

        this.light.color.setHex(0xf97316);
        this.light.position.set(actorX, groundY + 14, actorZ);
        this.light.intensity = 55 * fade;
        this.updateSparks(dt, actorX, groundY + 2, actorZ, t < 0.4, false);

        if (this.phaseTimer <= 0) {
          this.phase = 'idle';
          this.group.visible = false;
        }
      }
    }
  }

  private updateSparks(
    dt: number,
    cx: number,
    cy: number,
    cz: number,
    emit: boolean,
    inward: boolean,
  ): void {
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (s.life <= 0) {
        if (emit && Math.random() < 0.5) {
          const ang = Math.random() * Math.PI * 2;
          if (inward) {
            const rad = 10 + Math.random() * 8;
            s.x = cx + Math.cos(ang) * rad;
            s.y = cy + (Math.random() - 0.5) * 8;
            s.z = cz + Math.sin(ang) * rad;
            s.vx = (cx - s.x) * 2.2;
            s.vy = (cy - s.y) * 2.2;
            s.vz = (cz - s.z) * 2.2;
            s.maxLife = 0.45;
          } else {
            const spd = 10 + Math.random() * 24;
            s.x = cx + (Math.random() - 0.5) * 6;
            s.y = cy;
            s.z = cz + (Math.random() - 0.5) * 6;
            s.vx = Math.cos(ang) * spd;
            s.vy = 6 + Math.random() * 18;
            s.vz = Math.sin(ang) * spd;
            s.maxLife = 0.55 + Math.random() * 0.45;
          }
          s.life = s.maxLife;
          s.size = 0.7 + Math.random() * 1.3;
        }
      } else {
        s.life -= dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        if (!inward) s.vy -= 18 * dt;
      }

      if (s.life > 0) {
        const k = s.life / s.maxLife;
        _dummy.position.set(s.x, s.y, s.z);
        _dummy.scale.setScalar(s.size * k);
      } else {
        _dummy.position.set(0, -60, 0);
        _dummy.scale.setScalar(0.001);
      }
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
  }

  public getMouthWorldPos(
    actorX: number,
    actorZ: number,
    groundY: number,
    heading: number,
    actorRoot: THREE.Object3D,
    out: THREE.Vector3,
  ): THREE.Vector3 {
    actorRoot.updateMatrixWorld(true);
    _fwd.set(-Math.sin(heading), 0, -Math.cos(heading)).normalize();
    if (this.mouthBone) {
      this.mouthBone.getWorldPosition(out);
      out.addScaledVector(_fwd, 2.2);
      out.y -= 1.35;
    } else {
      out.set(actorX + _fwd.x * 12.0, groundY + 18.5, actorZ + _fwd.z * 12.0);
    }
    return out;
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}

/**
 * Mid-air Beam Clash VFX rendered above the portfolio when Godzilla & Kurama
 * fire their powers directly at each other from opposite sides.
 */
export class SkyClashVfx {
  public readonly group = new THREE.Group();
  private coreSphere: THREE.Mesh;
  private outerSphere: THREE.Mesh;
  private shockRingA: THREE.Mesh;
  private shockRingB: THREE.Mesh;
  private light: THREE.PointLight;
  private sparkMesh: THREE.InstancedMesh;
  private sparks: SparkSlot[] = [];
  private disposables: { dispose: () => void }[] = [];

  constructor(parentScene: THREE.Group) {
    this.group.visible = false;
    parentScene.add(this.group);

    const track = <T extends { dispose: () => void }>(d: T): T => {
      this.disposables.push(d);
      return d;
    };

    const sphereGeo = track(new THREE.SphereGeometry(1, 22, 16));
    this.coreSphere = new THREE.Mesh(
      sphereGeo,
      track(createOrbMaterial(0xffffff, 0x38bdf8, 0.95, 1.4)),
    );
    this.outerSphere = new THREE.Mesh(
      sphereGeo,
      track(createOrbMaterial(0xf97316, 0xa855f7, 0.72, 1.9)),
    );
    this.group.add(this.coreSphere, this.outerSphere);

    const planeGeo = track(new THREE.PlaneGeometry(2, 2));
    this.shockRingA = new THREE.Mesh(
      planeGeo,
      track(createRadialDiscMaterial(0x38bdf8, 0.85, true)),
    );
    this.shockRingB = new THREE.Mesh(
      planeGeo,
      track(createRadialDiscMaterial(0xf97316, 0.85, true)),
    );
    this.shockRingB.rotation.x = Math.PI * 0.5;
    this.group.add(this.shockRingA, this.shockRingB);

    this.light = new THREE.PointLight(0xe0f2fe, 0, 180, 1.3);
    this.group.add(this.light);

    const sparkGeo = track(new THREE.DodecahedronGeometry(0.65, 0));
    const sparkMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xfde68a,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.sparkMesh = track(new THREE.InstancedMesh(sparkGeo, sparkMat, 36));
    this.sparkMesh.frustumCulled = false;
    for (let i = 0; i < 36; i++) {
      this.sparks.push({ x: 0, y: -60, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 1 });
      _dummy.position.set(0, -60, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.sparkMesh);
  }

  public update(dt: number, elapsed: number, active: boolean, pos: THREE.Vector3): void {
    if (!active) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    const flicker = 1 + Math.sin(elapsed * 34) * 0.14 + Math.cos(elapsed * 23) * 0.1;

    (this.coreSphere.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    (this.outerSphere.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    (this.shockRingA.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;
    (this.shockRingB.material as THREE.ShaderMaterial).uniforms.uTime.value = elapsed;

    this.coreSphere.position.copy(pos);
    this.outerSphere.position.copy(pos);
    this.coreSphere.scale.setScalar(7.5 * flicker);
    this.outerSphere.scale.setScalar(13.5 * flicker);

    const sT = (elapsed * 1.6) % 1;
    this.shockRingA.position.copy(pos);
    this.shockRingA.scale.setScalar(8 + sT * 36);
    this.shockRingA.rotation.y = elapsed * 1.4;
    (this.shockRingA.material as THREE.ShaderMaterial).uniforms.uOpacity.value = (1 - sT) * 0.85;

    const sT2 = (elapsed * 1.6 + 0.5) % 1;
    this.shockRingB.position.copy(pos);
    this.shockRingB.scale.setScalar(8 + sT2 * 38);
    (this.shockRingB.material as THREE.ShaderMaterial).uniforms.uOpacity.value = (1 - sT2) * 0.85;

    this.light.position.copy(pos);
    this.light.intensity = 75 * flicker;

    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (s.life <= 0) {
        if (Math.random() < 0.6) {
          const theta = Math.random() * Math.PI * 2;
          const phi = Math.acos(2 * Math.random() - 1);
          const spd = 16 + Math.random() * 28;
          s.x = pos.x;
          s.y = pos.y;
          s.z = pos.z;
          s.vx = Math.sin(phi) * Math.cos(theta) * spd;
          s.vy = Math.cos(phi) * spd;
          s.vz = Math.sin(phi) * Math.sin(theta) * spd;
          s.maxLife = 0.45 + Math.random() * 0.45;
          s.life = s.maxLife;
          s.size = 0.8 + Math.random() * 1.4;
        }
      } else {
        s.life -= dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
      }

      if (s.life > 0) {
        const k = s.life / s.maxLife;
        _dummy.position.set(s.x, s.y, s.z);
        _dummy.scale.setScalar(s.size * k);
      } else {
        _dummy.position.set(0, -60, 0);
        _dummy.scale.setScalar(0.001);
      }
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
