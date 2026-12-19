import * as THREE from 'three';
import {
  backgroundGlbQueue,
  completeAssetTask,
  createConfiguredGltfLoader,
  loadGltfWithRetry,
  registerAssetTask,
  waitForInitialWorldReady,
  yieldFrames,
} from './assetQueue';

export interface HeroIronManRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  updateVisuals: (
    dt: number,
    speed: number,
    isBoosting: boolean,
    isLanded: boolean,
    elapsed: number,
    vx?: number,
    vy?: number,
    vz?: number,
    isAccelerating?: boolean,
  ) => void;
  triggerFlyEmote: () => void;
  ensureLoaded: () => void;
  dispose: () => void;
}

const PLUME_VERT = /* glsl */ `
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

const PLUME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uPower;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    float axial = smoothstep(0.0, 0.88, vUv.y);
    float coreTip = pow(vUv.y, 1.8);
    vec3 viewDir = normalize(vViewPos);
    float fresnel = pow(abs(dot(normalize(vNormalView), viewDir)), 1.6);
    float machRing = 0.78 + 0.22 * sin(vUv.y * 34.0 + uTime * 52.0);
    float alpha = axial * fresnel * machRing * uPower;

    vec3 outerCol = vec3(0.18, 0.74, 1.0);
    vec3 coreCol = vec3(1.0, 0.98, 0.94);
    vec3 col = mix(outerCol, coreCol, coreTip * fresnel);

    gl_FragColor = vec4(col, alpha * 0.92);
  }
`;

const VAPOR_VERT = /* glsl */ `
  attribute float aAlpha;
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    vUv = uv;
    vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const VAPOR_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying vec2 vUv;
  varying float vAlpha;

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r2 = dot(p, p);
    float soft = exp(-r2 * 3.4) * smoothstep(1.0, 0.45, length(p));
    float wisp = 0.65 + 0.35 * noise2(vUv * 4.5);
    gl_FragColor = vec4(uColor, soft * wisp * vAlpha);
  }
`;

interface DustWisp {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  scale: number;
}

interface SlipstreamWisp {
  x: number;
  y: number;
  z: number;
  len: number;
  spdMul: number;
  alpha: number;
}

/**
 * Loads the Iron Man GLTF model (~1.72m tall), renders soft GLSL plasma exhaust
 * plumes on boots + subtle hand plumes, suit/leg rocket-ignition shake,
 * and realistic soft-vapor takeoff dust + high-speed slipstream wind (none on idle).
 */
export function createHeroIronMan(_isSoftwareGl: boolean): HeroIronManRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const plumeUniforms = {
    uTime: { value: 0 },
    uPower: { value: 0 },
  };
  const plumeMat = track(
    new THREE.ShaderMaterial({
      vertexShader: PLUME_VERT,
      fragmentShader: PLUME_FRAG,
      uniforms: plumeUniforms,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // Boot plasma jet plumes
  const bootPlumeGeo = track(new THREE.CylinderGeometry(0.035, 0.1, 0.65, 12, 1, true));
  bootPlumeGeo.translate(0, -0.325, 0);

  const coreGlowGeo = track(new THREE.SphereGeometry(0.045, 8, 8));
  const coreGlowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xdcf6ff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  const leftBootPlume = new THREE.Mesh(bootPlumeGeo, plumeMat);
  leftBootPlume.position.set(-0.12, 0.04, 0.02);
  leftBootPlume.add(new THREE.Mesh(coreGlowGeo, coreGlowMat));
  const rightBootPlume = new THREE.Mesh(bootPlumeGeo, plumeMat);
  rightBootPlume.position.set(0.12, 0.04, 0.02);
  rightBootPlume.add(new THREE.Mesh(coreGlowGeo, coreGlowMat));
  bodyGroup.add(leftBootPlume, rightBootPlume);

  // Realistic repulsor plasma plumes for hands
  const handPlumeGeo = track(new THREE.CylinderGeometry(0.02, 0.062, 0.36, 10, 1, true));
  handPlumeGeo.translate(0, -0.18, 0);

  const leftHandPlume = new THREE.Mesh(handPlumeGeo, plumeMat);
  leftHandPlume.position.set(-0.34, 0.78, 0.03);
  leftHandPlume.add(new THREE.Mesh(coreGlowGeo, coreGlowMat));
  const rightHandPlume = new THREE.Mesh(handPlumeGeo, plumeMat);
  rightHandPlume.position.set(0.34, 0.78, 0.03);
  rightHandPlume.add(new THREE.Mesh(coreGlowGeo, coreGlowMat));
  bodyGroup.add(leftHandPlume, rightHandPlume);

  // Soft-alpha radial vapor puffs for takeoff ground dust blast (NO hard rings!)
  const WISP_COUNT = 20;
  const wispGeo = track(new THREE.PlaneGeometry(1.0, 1.0));
  const wispAlphas = new Float32Array(WISP_COUNT);
  wispGeo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(wispAlphas, 1));
  const wispMat = track(
    new THREE.ShaderMaterial({
      vertexShader: VAPOR_VERT,
      fragmentShader: VAPOR_FRAG,
      uniforms: { uColor: { value: new THREE.Color(0xdce8ef) } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const wispMesh = new THREE.InstancedMesh(wispGeo, wispMat, WISP_COUNT);
  wispMesh.frustumCulled = false;
  wispMesh.visible = false;
  root.add(wispMesh);

  const dustWisps: DustWisp[] = [];
  for (let i = 0; i < WISP_COUNT; i++) {
    dustWisps.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 0.65, scale: 1 });
  }

  // Soft high-speed slipstream vapor wisps (ONLY when flying fast > 9 m/s, zero on idle!)
  const SLIP_COUNT = 16;
  const slipGeo = track(new THREE.PlaneGeometry(0.14, 1.0));
  const slipAlphas = new Float32Array(SLIP_COUNT);
  slipGeo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(slipAlphas, 1));
  const slipMat = track(
    new THREE.ShaderMaterial({
      vertexShader: VAPOR_VERT,
      fragmentShader: VAPOR_FRAG,
      uniforms: { uColor: { value: new THREE.Color(0xeef8ff) } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const slipMesh = new THREE.InstancedMesh(slipGeo, slipMat, SLIP_COUNT);
  slipMesh.frustumCulled = false;
  slipMesh.visible = false;
  root.add(slipMesh);

  const slips: SlipstreamWisp[] = [];
  for (let i = 0; i < SLIP_COUNT; i++) {
    slips.push({
      x: (Math.random() - 0.5) * 3.0,
      y: (Math.random() - 0.3) * 2.0,
      z: (Math.random() - 0.5) * 3.6,
      len: 0.9 + Math.random() * 1.1,
      spdMul: 0.85 + Math.random() * 0.45,
      alpha: 0,
    });
  }

  let disposed = false;
  let heroMixer: THREE.AnimationMixer | null = null;
  let heroIdleAction: THREE.AnimationAction | null = null;
  let heroEmoteAction: THREE.AnimationAction | null = null;
  let heroActiveAction: THREE.AnimationAction | null = null;
  let takeoffTimer = 0;
  let landingTimer = 0;
  const restPose: { node: THREE.Object3D; quat: THREE.Quaternion }[] = [];

  // Cached skeleton bones for situational pose layering (flight, boost, ground run, landing)
  interface HeroBones {
    spine?: THREE.Object3D;
    upperSpine?: THREE.Object3D;
    head?: THREE.Object3D;
    upperArmL?: THREE.Object3D;
    upperArmR?: THREE.Object3D;
    lowerArmL?: THREE.Object3D;
    lowerArmR?: THREE.Object3D;
    thighL?: THREE.Object3D;
    thighR?: THREE.Object3D;
    calfL?: THREE.Object3D;
    calfR?: THREE.Object3D;
    handL?: THREE.Object3D;
    handR?: THREE.Object3D;
    footL?: THREE.Object3D;
    footR?: THREE.Object3D;
  }
  const bones: HeroBones = {};
  const _bonePos = new THREE.Vector3();
  const _invRootQuat = new THREE.Quaternion();
  let loadStarted = false;
  let loadPromise: Promise<void> | null = null;
  registerAssetTask('hero-ironman', 'Loading Iron Man hero...');

  const startLoad = (): Promise<void> => {
    if (loadPromise) return loadPromise;
    if (disposed) {
      completeAssetTask('hero-ironman');
      return Promise.resolve();
    }
    loadStarted = true;
    const loader = createConfiguredGltfLoader();
    loadPromise = loadGltfWithRetry(loader, '/iron_man_fortnite.glb')
      .then((gltf) => {
      if (disposed) return;
      const model = gltf.scene;
      model.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const targetHeight = 1.88;
      const scale = targetHeight / Math.max(size.y, 0.01);

      model.scale.setScalar(scale);
      model.position.set(
        -center.x * scale,
        -box.min.y * scale,
        -center.z * scale,
      );
      model.rotation.y = Math.PI;

      const scaledHalfW = (size.x * scale) * 0.5;
      const scaledH = size.y * scale;
      leftHandPlume.position.set(-scaledHalfW * 0.78, scaledH * 0.44, 0.04);
      rightHandPlume.position.set(scaledHalfW * 0.78, scaledH * 0.44, 0.04);

      model.traverse((child) => {
        if ((child as THREE.Bone).isBone) {
          restPose.push({ node: child, quat: child.quaternion.clone() });
        }
        const name = child.name.toLowerCase();
        if (name.startsWith('spine_02')) bones.spine = child;
        else if (name.startsWith('spine_04')) bones.upperSpine = child;
        else if (name.startsWith('head_')) bones.head = child;
        else if (name.startsWith('upperarm_l')) bones.upperArmL = child;
        else if (name.startsWith('upperarm_r')) bones.upperArmR = child;
        else if (name.startsWith('lowerarm_l')) bones.lowerArmL = child;
        else if (name.startsWith('lowerarm_r')) bones.lowerArmR = child;
        else if (name.startsWith('thigh_l')) bones.thighL = child;
        else if (name.startsWith('thigh_r')) bones.thighR = child;
        else if (name.startsWith('calf_l')) bones.calfL = child;
        else if (name.startsWith('calf_r')) bones.calfR = child;
        else if (name.startsWith('hand_l')) bones.handL = child;
        else if (name.startsWith('hand_r')) bones.handR = child;
        else if (name.startsWith('foot_l')) bones.footL = child;
        else if (name.startsWith('foot_r')) bones.footR = child;

        const mesh = child as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = !_isSoftwareGl;
          mesh.receiveShadow = true;
          mesh.frustumCulled = false;
          if (mesh.geometry) track(mesh.geometry);
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (m) track(m);
          }
        }
      });

      bodyGroup.add(model);

      heroMixer = new THREE.AnimationMixer(model);
      const idleClip =
        gltf.animations.find((c) => c.name === 'HighTower_Tomato_STG01_Male_Idle.001') ??
        gltf.animations.find((c) => c.name === 'HighTower_Tomato_STG01_Male_Idle') ??
        gltf.animations[0];
      const emoteClip =
        gltf.animations.find((c) => c.name === 'Emote_HighTower_Tomato_ToSuit_CMM.001') ??
        gltf.animations.find((c) => c.name.includes('Emote_HighTower_Tomato_ToSuit'));
      if (idleClip) {
        heroIdleAction = heroMixer.clipAction(idleClip);
      }
      if (emoteClip) {
        heroEmoteAction = heroMixer.clipAction(emoteClip);
      }
    })
    .catch((err) => {
      console.error('Failed to load Iron Man model:', err);
    })
    .finally(() => {
      completeAssetTask('hero-ironman', 'Iron Man ready');
    });
    return loadPromise;
  };

  // Defer Iron Man GLB until critical car & terrain assets are ready
  void waitForInitialWorldReady().then(() =>
    backgroundGlbQueue.enqueue(async () => {
      if (disposed || loadStarted) return;
      await yieldFrames(2);
      await startLoad();
    }),
  );

  let smoothPower = 0;
  let wasLanded = true;
  let airIdleTime = 0;
  let wasFlyingActive = false;
  let legShake = 0;
  let landingImpact = 0;
  let groundWalkPhase = 0;
  let flightBlend = 0;
  let boostBlend = 0;
  const _dummy = new THREE.Object3D();
  const _dir = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _deltaQuat = new THREE.Quaternion();

  const applyBoneDelta = (bone: THREE.Object3D | undefined, rx: number, ry: number, rz: number) => {
    if (!bone || (Math.abs(rx) < 0.001 && Math.abs(ry) < 0.001 && Math.abs(rz) < 0.001)) return;
    _euler.set(rx, ry, rz, 'XYZ');
    _deltaQuat.setFromEuler(_euler);
    bone.quaternion.multiply(_deltaQuat);
  };

  const triggerWindBurst = (yStart: number, backwardBias: number) => {
    for (let i = 0; i < WISP_COUNT; i++) {
      const ang = (i / WISP_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const spd = 3.2 + Math.random() * 2.5;
      dustWisps[i].active = true;
      dustWisps[i].age = 0;
      dustWisps[i].life = 0.5 + Math.random() * 0.25;
      dustWisps[i].x = Math.cos(ang) * 0.25;
      dustWisps[i].y = yStart;
      dustWisps[i].z = Math.sin(ang) * 0.25;
      dustWisps[i].vx = Math.cos(ang) * spd;
      dustWisps[i].vy = 0.45 + Math.random() * 0.65 - backwardBias * 0.35;
      dustWisps[i].vz = Math.sin(ang) * spd + backwardBias;
      dustWisps[i].scale = 0.8 + Math.random() * 0.7;
    }
  };

  const updateVisuals = (
    dt: number,
    speed: number,
    isBoosting: boolean,
    isLanded: boolean,
    elapsed: number,
    vx = 0,
    vy = 0,
    vz = 0,
    isAccelerating = false,
  ) => {
    // 0. Exact clip & time-range animation state machine
    const isTakeoff = wasLanded && !isLanded;
    const isLanding = !wasLanded && isLanded;
    const isHoldingFly = isAccelerating || isBoosting;

    if (isTakeoff) {
      takeoffTimer = 3.17 - 1.96; // Play smoothly from 1.96s directly into the 3.17s flight pose
      landingTimer = 0;
      if (heroEmoteAction) heroEmoteAction.time = 1.96;
    } else if (isLanding) {
      takeoffTimer = 0;
      landingTimer = 0.85; // Play idle.001 (0.00s -> 2.54s) while landing to ground
    }

    if (takeoffTimer > 0) takeoffTimer = Math.max(0, takeoffTimer - dt);
    if (landingTimer > 0) landingTimer = Math.max(0, landingTimer - dt);

    if (heroMixer) {
      if (takeoffTimer > 0 && heroEmoteAction) {
        // Starting to fly from ground: Emote_HighTower_Tomato_ToSuit_CMM.001 [1.96 -> 3.17]
        heroEmoteAction.paused = false;
        if (heroActiveAction !== heroEmoteAction) {
          heroEmoteAction.reset().setEffectiveWeight(1).play();
          heroEmoteAction.time = 1.96;
          heroActiveAction?.crossFadeTo(heroEmoteAction, 0.12, true);
          heroActiveAction = heroEmoteAction;
        }
        heroEmoteAction.timeScale = 1.0;
        heroMixer.update(dt);
        if (heroEmoteAction.time >= 3.17) {
          heroEmoteAction.time = 3.17;
          takeoffTimer = 0;
        }
      } else if (!isLanded && heroEmoteAction) {
        // Hold Emote_HighTower_Tomato_ToSuit_CMM.001 at 3.17s cleanly while flying
        if (heroActiveAction !== heroEmoteAction) {
          heroEmoteAction.reset().setEffectiveWeight(1).play();
          heroEmoteAction.time = 3.17;
          heroActiveAction?.crossFadeTo(heroEmoteAction, 0.15, true);
          heroActiveAction = heroEmoteAction;
        }
        heroEmoteAction.paused = true;
        heroEmoteAction.time = 3.17;
        heroMixer.update(0.0001);
      } else {
        // Staying on land: static pose
        if (heroActiveAction) {
          heroActiveAction.stop();
          heroActiveAction = null;
        }
        for (let i = 0; i < restPose.length; i++) {
          restPose[i].node.quaternion.copy(restPose[i].quat);
        }
      }
    }

    // 1. Ground takeoff & heroic landing impact
    if (isTakeoff) {
      legShake = 1.0;
      airIdleTime = 0;
      wasFlyingActive = isAccelerating || isBoosting;
      triggerWindBurst(0.14, 0);
    } else if (isLanding) {
      landingImpact = 1.0;
      triggerWindBurst(0.12, 0);
    }
    wasLanded = isLanded;

    if (landingImpact > 0) {
      landingImpact = Math.max(0, landingImpact - dt * 1.85);
    }

    const horizSpeed = Math.hypot(vx, vz);
    flightBlend = THREE.MathUtils.damp(
      flightBlend,
      !isLanded && (horizSpeed > 2.2 || isBoosting) ? 1 : 0,
      5.5,
      dt,
    );
    boostBlend = THREE.MathUtils.damp(
      boostBlend,
      !isLanded && isBoosting ? 1 : 0,
      6.0,
      dt,
    );

    // Only apply ground walk stride when moving on land (never overwrite/accumulate bones during flight)
    if (isLanded && speed > 0.65) {
      groundWalkPhase += speed * dt * 2.4;
      const strideAmp = THREE.MathUtils.clamp(speed * 0.08, 0.2, 0.68);
      const legSwing = Math.sin(groundWalkPhase) * strideAmp;
      applyBoneDelta(bones.spine, THREE.MathUtils.clamp(speed * 0.03, 0, 0.22), 0, 0);
      applyBoneDelta(bones.thighL, legSwing, 0, 0);
      applyBoneDelta(bones.thighR, -legSwing, 0, 0);
      applyBoneDelta(bones.calfL, Math.max(0, -legSwing) * 0.85, 0, 0);
      applyBoneDelta(bones.calfR, Math.max(0, legSwing) * 0.85, 0, 0);
      applyBoneDelta(bones.upperArmL, -legSwing * 0.75, 0, 0);
      applyBoneDelta(bones.upperArmR, legSwing * 0.75, 0, 0);
    }

    // 2. Rocket-ignition shake + wind blow burst when hovering idle in air and starting to fly
    const flyingActive = isAccelerating || isBoosting;
    if (!isLanded && !flyingActive) {
      airIdleTime += dt;
    } else if (isLanded) {
      airIdleTime = 0;
    }

    if (!isLanded && !wasFlyingActive && flyingActive && airIdleTime > 0.08) {
      legShake = 1.0;
      airIdleTime = 0;
      triggerWindBurst(0.25, 2.2);
    }
    wasFlyingActive = flyingActive;

    if (legShake > 0) {
      legShake = Math.max(0, legShake - dt * 1.35);
    }

    // Clearly visible multi-frequency rocket rumble + thruster recoil on suit/legs
    const diveLift = Math.sin(Math.max(0, -bodyGroup.rotation.x)) * 0.58;
    const buzz = !isLanded && isBoosting ? 0.22 : 0;
    const shakeMag = Math.min(1, legShake * legShake * 0.55 + legShake * 0.45 + buzz);
    if (shakeMag > 0.01) {
      const rumbleX =
        (Math.sin(elapsed * 48) * 0.6 + Math.sin(elapsed * 23) * 0.4) * 0.085 * shakeMag;
      const rumbleY =
        (Math.cos(elapsed * 54) * 0.65 + Math.sin(elapsed * 19) * 0.35) * 0.075 * shakeMag;
      const rumbleZ =
        (Math.sin(elapsed * 42) * 0.6 + Math.cos(elapsed * 21) * 0.4) * 0.085 * shakeMag;
      bodyGroup.position.set(rumbleX, diveLift + rumbleY, rumbleZ);
    } else {
      bodyGroup.position.set(0, diveLift, 0);
    }

    // Update ground takeoff dust wisps
    let anyDust = false;
    for (let i = 0; i < WISP_COUNT; i++) {
      const p = dustWisps[i];
      if (!p.active) {
        wispAlphas[i] = 0;
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        wispAlphas[i] = 0;
        continue;
      }
      anyDust = true;
      const t = p.age / p.life;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= Math.exp(-3.4 * dt);
      p.vz *= Math.exp(-3.4 * dt);
      p.vy *= Math.exp(-2.2 * dt);

      const sc = p.scale * (0.65 + t * 1.6);
      wispAlphas[i] = (1 - t) * (1 - t) * 0.34;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(-Math.PI * 0.35, Math.atan2(p.x, p.z), 0);
      _dummy.scale.setScalar(sc);
      _dummy.updateMatrix();
      wispMesh.setMatrixAt(i, _dummy.matrix);
    }
    wispMesh.visible = anyDust;
    if (anyDust) {
      wispMesh.instanceMatrix.needsUpdate = true;
      (wispGeo.attributes.aAlpha as THREE.InstancedBufferAttribute).needsUpdate = true;
    }

    // 3. Repulsor plasma plumes (boots + subtle hands) + leg thruster shake
    const targetPower = isLanded
      ? 0
      : THREE.MathUtils.clamp(0.4 + speed * 0.022 + (isBoosting ? 0.55 : 0) + shakeMag * 0.25, 0.35, 1.0);
    smoothPower = THREE.MathUtils.damp(smoothPower, targetPower, 12, dt);

    plumeUniforms.uTime.value = elapsed;
    plumeUniforms.uPower.value = smoothPower;

    const flicker = 0.92 + Math.sin(elapsed * 42) * 0.08 + shakeMag * Math.sin(elapsed * 95) * 0.16;
    const ignitionSurge = 1 + legShake * 0.45;
    const lenScale = (0.4 + smoothPower * (isBoosting ? 1.25 : 0.62)) * flicker * ignitionSurge;
    const radScale = (0.8 + smoothPower * 0.3) * (1 + legShake * 0.25);
    const active = smoothPower > 0.02;
    coreGlowMat.opacity = active ? THREE.MathUtils.clamp(smoothPower * 0.95, 0.25, 0.95) : 0;

    if (active) {
      bodyGroup.updateMatrixWorld(true);
      const syncToBone = (mesh: THREE.Mesh, bone: THREE.Object3D | undefined, yOff = 0) => {
        if (!bone) return;
        bone.getWorldPosition(_bonePos);
        bodyGroup.worldToLocal(_bonePos);
        mesh.position.set(_bonePos.x, _bonePos.y + yOff, _bonePos.z);
      };
      syncToBone(leftBootPlume, bones.footL, -0.04);
      syncToBone(rightBootPlume, bones.footR, -0.04);
      syncToBone(leftHandPlume, bones.handL, -0.02);
      syncToBone(rightHandPlume, bones.handR, -0.02);
    }

    leftBootPlume.scale.set(radScale, lenScale, radScale);
    rightBootPlume.scale.set(radScale, lenScale, radScale);
    leftBootPlume.rotation.z = shakeMag * (Math.sin(elapsed * 88) * 0.08 + Math.cos(elapsed * 33) * 0.04);
    rightBootPlume.rotation.z = shakeMag * (Math.cos(elapsed * 92) * 0.08 + Math.sin(elapsed * 35) * 0.04);
    leftBootPlume.rotation.x = shakeMag * Math.sin(elapsed * 76) * 0.06;
    rightBootPlume.rotation.x = shakeMag * Math.cos(elapsed * 81) * 0.06;
    leftBootPlume.visible = active;
    rightBootPlume.visible = active;

    const handLen = (0.35 + smoothPower * (isBoosting ? 0.85 : 0.45)) * flicker;
    const handRad = 0.72 + smoothPower * 0.25;
    leftHandPlume.scale.set(handRad, handLen, handRad);
    rightHandPlume.scale.set(handRad, handLen, handRad);
    leftHandPlume.visible = active;
    rightHandPlume.visible = active;

    // 4. High-speed slipstream vapor ONLY when flying fast (> 9 m/s); ZERO on air idle!
    const totalSpd = Math.hypot(vx, vy, vz);
    const slipStrength = isLanded ? 0 : THREE.MathUtils.smoothstep(totalSpd, 9.0, 26.0);
    if (slipStrength > 0.02) {
      slipMesh.visible = true;
      _invRootQuat.copy(root.quaternion).invert();
      _dir.set(vx, vy, vz).applyQuaternion(_invRootQuat);
      if (_dir.lengthSq() > 1e-4) _dir.normalize();
      else _dir.set(0, 0, -1);

      _quat.setFromUnitVectors(_up, _dir);
      const flowSpeed = totalSpd * 1.1;

      for (let i = 0; i < SLIP_COUNT; i++) {
        const s = slips[i];
        s.x -= _dir.x * flowSpeed * s.spdMul * dt;
        s.y -= _dir.y * flowSpeed * s.spdMul * dt;
        s.z -= _dir.z * flowSpeed * s.spdMul * dt;

        if (s.x < -1.6) s.x += 3.2;
        if (s.x > 1.6) s.x -= 3.2;
        if (s.y < -0.6) s.y += 2.2;
        if (s.y > 1.6) s.y -= 2.2;
        if (s.z < -1.8) s.z += 3.6;
        if (s.z > 1.8) s.z -= 3.6;

        slipAlphas[i] = slipStrength * (isBoosting ? 0.24 : 0.14);
        _dummy.position.set(s.x, s.y + 0.85, s.z);
        _dummy.quaternion.copy(_quat);
        _dummy.scale.set(1, s.len * (0.7 + slipStrength * 1.2), 1);
        _dummy.updateMatrix();
        slipMesh.setMatrixAt(i, _dummy.matrix);
      }
      slipMesh.instanceMatrix.needsUpdate = true;
      (slipGeo.attributes.aAlpha as THREE.InstancedBufferAttribute).needsUpdate = true;
    } else {
      slipMesh.visible = false;
    }
  };

  return {
    root,
    bodyGroup,
    updateVisuals,
    triggerFlyEmote: () => {
      startLoad();
      takeoffTimer = 3.17 - 1.96;
      if (heroEmoteAction) heroEmoteAction.time = 1.96;
    },
    ensureLoaded: startLoad,
    dispose: () => {
      disposed = true;
      if (heroMixer) heroMixer.stopAllAction();
      for (const d of disposables) d.dispose();
    },
  };
}
