import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  distanceToTrail,
  RIVER_WATER_LEVEL,
  riverCenterX,
  riverHalfWidth,
  terrainHeightAt,
  WORLD_PLAY_RADIUS,
} from './terrain';
import { ForestTextureLibrary } from './textures';
import { EnvironmentPreset } from '../types/portfolio';
import { createSpecGlossPlugin } from './treeModels';
import {
  backgroundGlbQueue,
  completeAssetTask,
  createConfiguredGltfLoader,
  loadGltfWithRetry,
  registerAssetTask,
  waitForInitialWorldReady,
  yieldFrames,
} from './assetQueue';
import { GodzillaPowerController, KuramaPowerController } from './monsterPowers';

export type AnimalSpecies =
  | 'deer'
  | 'rabbit'
  | 'fox'
  | 'elephant'
  | 'lion'
  | 'tiger'
  | 'trex_run'
  | 'trex_anim'
  | 'mamen_dragon'
  | 'godzilla'
  | 'kurama';
type AnimalBehaviorState = 'idle' | 'wandering' | 'alert' | 'flee';

export interface WildlifeObstacle {
  x: number;
  z: number;
  radius: number;
}

interface WildlifeActor {
  species: AnimalSpecies;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  legs: THREE.Object3D[];
  tailGroup?: THREE.Object3D;
  trunkGroup?: THREE.Object3D;
  leftEar?: THREE.Object3D;
  rightEar?: THREE.Object3D;
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  velX: number;
  velZ: number;
  heading: number;
  speed: number;
  targetX: number;
  targetZ: number;
  fleePath: { x: number; z: number }[];
  fleeWaypointIdx: number;
  replanCooldown: number;
  state: AnimalBehaviorState;
  stateTimer: number;
  idleVariant: number;
  idleSubTimer: number;
  walkPhase: number;
  hopHeight: number;
  bodyRadius: number;
  pathFollower: boolean; // Deer & rabbits that dynamically appear near the player's path
  timid: boolean; // Flees quickly into dense foliage on vehicle noise
  scale: number;
  isGlb?: boolean;
  mixer?: THREE.AnimationMixer;
  mixerAccum?: number;
  actions?: Record<string, THREE.AnimationAction>;
  activeActionName?: string;
  activeAction?: THREE.AnimationAction;
  jawBone?: THREE.Object3D;
  outsideFence?: boolean;
  godzillaPower?: GodzillaPowerController;
  kuramaPower?: KuramaPowerController;
}

type BuiltActorRig = Pick<
  WildlifeActor,
  'species' | 'root' | 'bodyGroup' | 'headGroup' | 'legs' | 'tailGroup' | 'trunkGroup' | 'leftEar' | 'rightEar'
>;

interface RealisticBird {
  root: THREE.Group;
  leftInnerWing: THREE.Group;
  leftOuterWing: THREE.Group;
  rightInnerWing: THREE.Group;
  rightOuterWing: THREE.Group;
  tailFan: THREE.Mesh;
  centerX: number;
  centerZ: number;
  orbitRadius: number;
  altitude: number;
  angle: number;
  angularSpeed: number;
  flapPhase: number;
  flapRate: number;
  glideBias: number;
}

export interface WildlifeSystem {
  root: THREE.Group;
  update: (
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerHeading: number,
    vehicleNoiseRadius: number,
    hornPulseActive: boolean,
    envPreset?: EnvironmentPreset,
    nightFactor?: number,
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

export function createWildlifeSystem(
  seed: number,
  textures: ForestTextureLibrary,
  foliageCovers: { x: number; z: number }[],
  isSoftwareGl: boolean,
  obstacles: WildlifeObstacle[] = [],
): WildlifeSystem {
  const rng = mulberry32(seed + 7711);
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // =========================================================================
  // REALISTIC PBR MATERIALS FOR ANIMALS & BIRDS
  // =========================================================================
  const deerMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.deerCoatMap,
      roughness: 0.88,
      metalness: 0.02,
    }),
  );
  const whiteFurMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf1eadc, roughness: 0.9, metalness: 0.0 }),
  );
  const antlerMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd8c8ae, roughness: 0.68, metalness: 0.04 }),
  );
  const hoofMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1b1918, roughness: 0.45, metalness: 0.1 }),
  );
  const eyeMat = track(
    new THREE.MeshStandardMaterial({ color: 0x0b0a0a, roughness: 0.12, metalness: 0.2 }),
  );
  const rabbitBrownMat = track(
    new THREE.MeshStandardMaterial({ color: 0x9b8672, roughness: 0.94, metalness: 0.0 }),
  );
  const rabbitGreyMat = track(
    new THREE.MeshStandardMaterial({ color: 0xb7afa5, roughness: 0.94, metalness: 0.0 }),
  );
  const innerEarMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd9a29b, roughness: 0.85, metalness: 0.0 }),
  );
  const foxFurMat = track(
    new THREE.MeshStandardMaterial({ color: 0xc95522, roughness: 0.88, metalness: 0.02 }),
  );
  const elephantMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.elephantHideMap,
      roughness: 0.94,
      metalness: 0.02,
    }),
  );
  const ivoryMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf6eedc, roughness: 0.34, metalness: 0.05 }),
  );
  const lionCoatMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.lionCoatMap,
      roughness: 0.86,
      metalness: 0.02,
    }),
  );
  const lionManeMat = track(
    new THREE.MeshStandardMaterial({ color: 0x623b1c, roughness: 0.94, metalness: 0.0 }),
  );
  const tigerCoatMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.tigerFurMap,
      roughness: 0.84,
      metalness: 0.02,
    }),
  );

  // Shared micro-geometries for eyes, noses, contact shadows
  const eyeGeo = track(new THREE.SphereGeometry(0.035, 8, 8));
  const shadowGeo = track(new THREE.PlaneGeometry(1, 1)).rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.42,
    }),
  );

  const addGroundShadow = (parent: THREE.Group, sx: number, sz: number) => {
    const sh = new THREE.Mesh(shadowGeo, shadowMat);
    sh.scale.set(sx, 1, sz);
    sh.position.y = 0.04;
    parent.add(sh);
  };

  // =========================================================================
  // 1. REALISTIC COMPOSITE DEER (STAG / DOE)
  // =========================================================================
  const buildDeer = (isStag: boolean): BuiltActorRig => {
    const g = new THREE.Group();
    const bodyGroup = new THREE.Group();
    g.add(bodyGroup);
    addGroundShadow(g, 1.35, 2.15);

    const legH = 0.94;
    // Sculpted chest, mid-torso & rounded hindquarters
    const torso = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.32, 0.88, 6, 12)).rotateX(Math.PI / 2),
      deerMat,
    );
    torso.position.set(0, legH + 0.24, 0);
    torso.castShadow = !isSoftwareGl;
    bodyGroup.add(torso);

    const chest = new THREE.Mesh(track(new THREE.SphereGeometry(0.34, 10, 8)), deerMat);
    chest.scale.set(0.92, 1.05, 1.15);
    chest.position.set(0, legH + 0.28, -0.44);
    bodyGroup.add(chest);

    const belly = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.24, 0.66, 5, 8)).rotateX(Math.PI / 2),
      whiteFurMat,
    );
    belly.position.set(0, legH + 0.08, 0.02);
    bodyGroup.add(belly);

    // 4 Articulated slender legs with hooves
    const legs: THREE.Object3D[] = [];
    const upperLegGeo = track(new THREE.CylinderGeometry(0.085, 0.055, 0.5, 8)).translate(0, -0.25, 0);
    const lowerLegGeo = track(new THREE.CylinderGeometry(0.05, 0.04, 0.44, 7)).translate(0, -0.72, 0);
    const hoofGeo = track(new THREE.CylinderGeometry(0.045, 0.052, 0.09, 7)).translate(0, -0.94, 0);
    const legOffsets: [number, number][] = [
      [-0.21, -0.46],
      [0.21, -0.46],
      [-0.21, 0.48],
      [0.21, 0.48],
    ];
    for (const [lx, lz] of legOffsets) {
      const legPivot = new THREE.Group();
      legPivot.position.set(lx, legH + 0.08, lz);
      const uMesh = new THREE.Mesh(upperLegGeo, deerMat);
      uMesh.castShadow = !isSoftwareGl;
      legPivot.add(uMesh, new THREE.Mesh(lowerLegGeo, deerMat), new THREE.Mesh(hoofGeo, hoofMat));
      bodyGroup.add(legPivot);
      legs.push(legPivot);
    }

    // Arched neck, sculpted head, ears, dark eyes & branched curved antlers
    const headGroup = new THREE.Group();
    headGroup.position.set(0, legH + 0.42, -0.58);
    bodyGroup.add(headGroup);

    const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.21, 0.68, 10)), deerMat);
    neck.position.set(0, 0.28, -0.08);
    neck.rotation.x = 0.28;
    neck.castShadow = !isSoftwareGl;
    headGroup.add(neck);

    const cranium = new THREE.Mesh(track(new THREE.SphereGeometry(0.16, 10, 8)), deerMat);
    cranium.scale.set(0.95, 0.92, 1.35);
    cranium.position.set(0, 0.62, -0.22);
    headGroup.add(cranium);

    const muzzle = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.065, 0.11, 0.34, 8)).rotateX(Math.PI / 2),
      deerMat,
    );
    muzzle.position.set(0, 0.56, -0.42);
    headGroup.add(muzzle);

    const nose = new THREE.Mesh(track(new THREE.SphereGeometry(0.052, 8, 6)), hoofMat);
    nose.position.set(0, 0.57, -0.58);
    headGroup.add(nose);

    let leftEar: THREE.Object3D | undefined;
    let rightEar: THREE.Object3D | undefined;
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(sx * 0.12, 0.65, -0.32);
      headGroup.add(eye);

      const ear = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.09, 8, 6)).scale(0.55, 1.65, 0.45),
        deerMat,
      );
      ear.position.set(sx * 0.15, 0.77, -0.14);
      ear.rotation.z = -sx * 0.52;
      ear.rotation.x = -0.2;
      headGroup.add(ear);
      if (sx < 0) leftEar = ear;
      else rightEar = ear;

      if (isStag) {
        const beamCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx * 0.07, 0.72, -0.18),
          new THREE.Vector3(sx * 0.24, 0.95, -0.1),
          new THREE.Vector3(sx * 0.34, 1.18, -0.22),
          new THREE.Vector3(sx * 0.26, 1.32, -0.34),
        ]);
        const beam = new THREE.Mesh(
          track(new THREE.TubeGeometry(beamCurve, 10, 0.022, 6, false)),
          antlerMat,
        );
        headGroup.add(beam);

        const tine1 = new THREE.Mesh(track(new THREE.ConeGeometry(0.018, 0.22, 5)), antlerMat);
        tine1.position.set(sx * 0.22, 1.04, -0.22);
        tine1.rotation.x = 0.65;
        headGroup.add(tine1);

        const tine2 = new THREE.Mesh(track(new THREE.ConeGeometry(0.016, 0.2, 5)), antlerMat);
        tine2.position.set(sx * 0.34, 1.24, -0.14);
        tine2.rotation.z = -sx * 0.45;
        headGroup.add(tine2);
      }
    }

    // White-flag tail
    const tailGroup = new THREE.Group();
    tailGroup.position.set(0, legH + 0.32, 0.62);
    const tailMesh = new THREE.Mesh(
      track(new THREE.ConeGeometry(0.085, 0.28, 7)).rotateX(Math.PI),
      whiteFurMat,
    );
    tailMesh.position.set(0, -0.1, 0.05);
    tailGroup.add(tailMesh);
    bodyGroup.add(tailGroup);

    return { species: 'deer', root: g, bodyGroup, headGroup, legs, tailGroup, leftEar, rightEar };
  };

  // =========================================================================
  // 2. REALISTIC FOREST RABBIT (WITH BOUNDING HOP GAIT & LONG EARS)
  // =========================================================================
  const buildRabbit = (variant: number) => {
    const g = new THREE.Group();
    const bodyGroup = new THREE.Group();
    g.add(bodyGroup);
    addGroundShadow(g, 0.52, 0.72);

    const coat = variant % 2 === 0 ? rabbitBrownMat : rabbitGreyMat;

    const haunch = new THREE.Mesh(track(new THREE.SphereGeometry(0.2, 10, 8)), coat);
    haunch.scale.set(0.95, 0.92, 1.18);
    haunch.position.set(0, 0.22, 0.08);
    haunch.castShadow = !isSoftwareGl;
    bodyGroup.add(haunch);

    const chest = new THREE.Mesh(track(new THREE.SphereGeometry(0.15, 9, 8)), coat);
    chest.position.set(0, 0.22, -0.12);
    bodyGroup.add(chest);

    const legs: THREE.Object3D[] = [];
    const frontPawGeo = track(new THREE.CylinderGeometry(0.032, 0.028, 0.18, 6)).translate(0, -0.09, 0);
    const hindFootGeo = track(new THREE.BoxGeometry(0.075, 0.05, 0.24)).translate(0, -0.08, -0.06);
    for (const sx of [-0.1, 0.1]) {
      const fl = new THREE.Mesh(frontPawGeo, coat);
      fl.position.set(sx, 0.18, -0.16);
      bodyGroup.add(fl);
      legs.push(fl);
    }
    for (const sx of [-0.13, 0.13]) {
      const hl = new THREE.Mesh(hindFootGeo, coat);
      hl.position.set(sx, 0.12, 0.12);
      bodyGroup.add(hl);
      legs.push(hl);
    }

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.3, -0.22);
    bodyGroup.add(headGroup);

    const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.12, 10, 8)), coat);
    head.scale.set(0.92, 0.9, 1.15);
    headGroup.add(head);

    const nose = new THREE.Mesh(track(new THREE.SphereGeometry(0.025, 6, 6)), innerEarMat);
    nose.position.set(0, -0.01, -0.13);
    headGroup.add(nose);

    let leftEar: THREE.Object3D | undefined;
    let rightEar: THREE.Object3D | undefined;
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.scale.setScalar(0.65);
      eye.position.set(sx * 0.085, 0.03, -0.075);
      headGroup.add(eye);

      const earPivot = new THREE.Group();
      earPivot.position.set(sx * 0.055, 0.09, 0.02);
      const outerEar = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(0.032, 0.19, 4, 6)),
        coat,
      );
      outerEar.scale.set(0.8, 1.0, 0.55);
      outerEar.position.y = 0.11;
      const innerEar = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(0.02, 0.14, 4, 5)),
        innerEarMat,
      );
      innerEar.scale.set(0.7, 1.0, 0.4);
      innerEar.position.set(0, 0.11, -0.015);
      earPivot.add(outerEar, innerEar);
      earPivot.rotation.z = -sx * 0.16;
      earPivot.rotation.x = -0.18;
      headGroup.add(earPivot);
      if (sx < 0) leftEar = earPivot;
      else rightEar = earPivot;
    }

    const tail = new THREE.Mesh(track(new THREE.SphereGeometry(0.082, 8, 8)), whiteFurMat);
    tail.position.set(0, 0.22, 0.32);
    bodyGroup.add(tail);

    return { species: 'rabbit' as const, root: g, bodyGroup, headGroup, legs, leftEar, rightEar };
  };

  // =========================================================================
  // 3. REALISTIC RED FOX
  // =========================================================================
  const buildFox = () => {
    const g = new THREE.Group();
    const bodyGroup = new THREE.Group();
    g.add(bodyGroup);
    addGroundShadow(g, 0.9, 1.55);

    const legH = 0.44;
    const torso = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.19, 0.58, 6, 10)).rotateX(Math.PI / 2),
      foxFurMat,
    );
    torso.position.set(0, legH + 0.14, 0);
    torso.castShadow = !isSoftwareGl;
    bodyGroup.add(torso);

    const chestRuff = new THREE.Mesh(track(new THREE.SphereGeometry(0.16, 8, 8)), whiteFurMat);
    chestRuff.position.set(0, legH + 0.11, -0.34);
    bodyGroup.add(chestRuff);

    const legs: THREE.Object3D[] = [];
    const upperGeo = track(new THREE.CylinderGeometry(0.052, 0.038, 0.22, 7)).translate(0, -0.11, 0);
    const sockGeo = track(new THREE.CylinderGeometry(0.036, 0.03, 0.22, 7)).translate(0, -0.33, 0);
    for (const [lx, lz] of [
      [-0.13, -0.3],
      [0.13, -0.3],
      [-0.13, 0.3],
      [0.13, 0.3],
    ]) {
      const lp = new THREE.Group();
      lp.position.set(lx, legH + 0.04, lz);
      lp.add(new THREE.Mesh(upperGeo, foxFurMat), new THREE.Mesh(sockGeo, hoofMat));
      bodyGroup.add(lp);
      legs.push(lp);
    }

    const headGroup = new THREE.Group();
    headGroup.position.set(0, legH + 0.22, -0.44);
    bodyGroup.add(headGroup);

    const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.14, 9, 8)), foxFurMat);
    head.scale.set(1.02, 0.88, 1.15);
    headGroup.add(head);

    const snout = new THREE.Mesh(
      track(new THREE.ConeGeometry(0.075, 0.26, 8)).rotateX(-Math.PI / 2),
      foxFurMat,
    );
    snout.position.set(0, -0.02, -0.2);
    headGroup.add(snout);

    const nose = new THREE.Mesh(track(new THREE.SphereGeometry(0.028, 6, 6)), hoofMat);
    nose.position.set(0, -0.015, -0.33);
    headGroup.add(nose);

    let leftEar: THREE.Object3D | undefined;
    let rightEar: THREE.Object3D | undefined;
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.scale.setScalar(0.72);
      eye.position.set(sx * 0.085, 0.03, -0.1);
      headGroup.add(eye);

      const ear = new THREE.Mesh(track(new THREE.ConeGeometry(0.06, 0.17, 5)), foxFurMat);
      ear.position.set(sx * 0.09, 0.16, -0.01);
      ear.rotation.z = -sx * 0.2;
      headGroup.add(ear);
      if (sx < 0) leftEar = ear;
      else rightEar = ear;
    }

    const tailGroup = new THREE.Group();
    tailGroup.position.set(0, legH + 0.16, 0.42);
    const tailBrush = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.085, 0.44, 5, 8)).rotateX(1.32),
      foxFurMat,
    );
    tailBrush.position.set(0, -0.06, 0.26);
    const tailTip = new THREE.Mesh(track(new THREE.SphereGeometry(0.095, 8, 8)), whiteFurMat);
    tailTip.position.set(0, -0.14, 0.52);
    tailGroup.add(tailBrush, tailTip);
    bodyGroup.add(tailGroup);

    return { species: 'fox' as const, root: g, bodyGroup, headGroup, legs, tailGroup, leftEar, rightEar };
  };

  // =========================================================================
  // 4. REALISTIC MAJESTIC ELEPHANT (FLAPPING EARS, SWAYING TRUNK & IVORY TUSKS)
  // =========================================================================
  const buildElephant = () => {
    const g = new THREE.Group();
    const bodyGroup = new THREE.Group();
    g.add(bodyGroup);
    addGroundShadow(g, 3.3, 4.9);

    const legH = 1.65;

    // Massive rounded back, broad shoulders & sloping rump
    const torso = new THREE.Mesh(
      track(new THREE.SphereGeometry(1.18, 14, 12)).scale(0.95, 1.02, 1.48),
      elephantMat,
    );
    torso.position.set(0, legH + 0.85, 0.05);
    torso.castShadow = !isSoftwareGl;
    torso.receiveShadow = true;
    bodyGroup.add(torso);

    const shoulderHump = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.96, 12, 10)).scale(1.0, 0.92, 0.95),
      elephantMat,
    );
    shoulderHump.position.set(0, legH + 1.15, -0.88);
    shoulderHump.castShadow = !isSoftwareGl;
    bodyGroup.add(shoulderHump);

    // 4 Columnar Elephant Pillar Legs with subtle ivory toenails
    const legs: THREE.Object3D[] = [];
    const pillarGeo = track(new THREE.CylinderGeometry(0.32, 0.36, legH + 0.15, 10)).translate(
      0,
      -(legH + 0.15) * 0.5,
      0,
    );
    const footPadGeo = track(new THREE.CylinderGeometry(0.36, 0.39, 0.22, 10)).translate(
      0,
      -legH - 0.02,
      0,
    );
    for (const [lx, lz] of [
      [-0.64, -1.04],
      [0.64, -1.04],
      [-0.62, 1.04],
      [0.62, 1.04],
    ]) {
      const lp = new THREE.Group();
      lp.position.set(lx, legH + 0.14, lz);
      const pillar = new THREE.Mesh(pillarGeo, elephantMat);
      pillar.castShadow = !isSoftwareGl;
      lp.add(pillar, new THREE.Mesh(footPadGeo, elephantMat));
      for (const nx of [-0.14, 0, 0.14]) {
        const nail = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.07, 0.07)), ivoryMat);
        nail.position.set(nx, -legH - 0.06, -0.35);
        lp.add(nail);
      }
      bodyGroup.add(lp);
      legs.push(lp);
    }

    // Domed Skull, Flapping Ears, Curved Ivory Tusks & Swaying Articulated Trunk
    const headGroup = new THREE.Group();
    headGroup.position.set(0, legH + 1.12, -1.62);
    bodyGroup.add(headGroup);

    const skull = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.74, 12, 10)).scale(0.95, 1.08, 0.96),
      elephantMat,
    );
    skull.castShadow = !isSoftwareGl;
    headGroup.add(skull);

    // Wide Fan-Shaped Articulated Ears
    const earShape = new THREE.Shape();
    earShape.moveTo(0, 0.52);
    earShape.quadraticCurveTo(0.88, 0.62, 0.96, 0.05);
    earShape.quadraticCurveTo(0.86, -0.58, 0.25, -0.68);
    earShape.quadraticCurveTo(0.02, -0.5, 0, -0.1);
    earShape.closePath();
    const earGeo = track(
      new THREE.ExtrudeGeometry(earShape, {
        depth: 0.06,
        bevelEnabled: true,
        bevelSize: 0.03,
        bevelThickness: 0.03,
        bevelSegments: 2,
      }),
    );

    const leftEar = new THREE.Group();
    leftEar.position.set(-0.56, 0.14, 0.18);
    const lEarMesh = new THREE.Mesh(earGeo, elephantMat);
    lEarMesh.scale.x = -1;
    leftEar.add(lEarMesh);
    leftEar.rotation.y = 0.45;
    headGroup.add(leftEar);

    const rightEar = new THREE.Group();
    rightEar.position.set(0.56, 0.14, 0.18);
    rightEar.add(new THREE.Mesh(earGeo, elephantMat));
    rightEar.rotation.y = -0.45;
    headGroup.add(rightEar);

    // Eyes & Sweeping Curved Ivory Tusks
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.scale.setScalar(1.65);
      eye.position.set(sx * 0.48, 0.12, -0.5);
      headGroup.add(eye);

      const tuskCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.28, -0.26, -0.52),
        new THREE.Vector3(sx * 0.36, -0.52, -1.05),
        new THREE.Vector3(sx * 0.32, -0.35, -1.58),
      ]);
      const tusk = new THREE.Mesh(
        track(new THREE.TubeGeometry(tuskCurve, 12, 0.068, 8, false)),
        ivoryMat,
      );
      tusk.castShadow = !isSoftwareGl;
      headGroup.add(tusk);
    }

    // Swaying Curved Trunk
    const trunkGroup = new THREE.Group();
    trunkGroup.position.set(0, -0.18, -0.62);
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.58, -0.24),
      new THREE.Vector3(0, -1.25, -0.22),
      new THREE.Vector3(0, -1.68, -0.42),
    ]);
    const trunkMesh = new THREE.Mesh(
      track(new THREE.TubeGeometry(trunkCurve, 14, 0.15, 9, false)),
      elephantMat,
    );
    trunkMesh.castShadow = !isSoftwareGl;
    trunkGroup.add(trunkMesh);
    headGroup.add(trunkGroup);

    // Tufted Swishing Tail
    const tailGroup = new THREE.Group();
    tailGroup.position.set(0, legH + 0.65, 1.68);
    const tailCord = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.055, 0.035, 1.05, 6)).translate(0, -0.52, 0),
      elephantMat,
    );
    const tailTuft = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 7, 7)), hoofMat);
    tailTuft.position.y = -1.05;
    tailGroup.add(tailCord, tailTuft);
    bodyGroup.add(tailGroup);

    return {
      species: 'elephant' as const,
      root: g,
      bodyGroup,
      headGroup,
      legs,
      tailGroup,
      trunkGroup,
      leftEar,
      rightEar,
    };
  };

  // =========================================================================
  // 5. REALISTIC BIG CAT BUILDER (LION WITH SHAGGY MANE & BENGAL TIGER!)
  // =========================================================================
  const buildBigCat = (species: 'lion' | 'tiger', hasMane: boolean) => {
    const g = new THREE.Group();
    const bodyGroup = new THREE.Group();
    g.add(bodyGroup);
    addGroundShadow(g, 1.45, 2.55);

    const coat = species === 'tiger' ? tigerCoatMat : lionCoatMat;
    const legH = species === 'tiger' ? 0.78 : 0.82;

    // Powerful Feline Muscular Shoulders, Sleek Waist & Hindquarters
    const chest = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.42, 12, 10)).scale(0.92, 1.0, 1.15),
      coat,
    );
    chest.position.set(0, legH + 0.25, -0.44);
    chest.castShadow = !isSoftwareGl;
    bodyGroup.add(chest);

    const midTorso = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.32, 0.88, 6, 12)).rotateX(Math.PI / 2),
      coat,
    );
    midTorso.position.set(0, legH + 0.22, 0.05);
    midTorso.castShadow = !isSoftwareGl;
    bodyGroup.add(midTorso);

    const rump = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.35, 10, 8)).scale(0.92, 0.96, 1.12),
      coat,
    );
    rump.position.set(0, legH + 0.22, 0.56);
    bodyGroup.add(rump);

    if (species === 'tiger') {
      const belly = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(0.24, 0.75, 5, 8)).rotateX(Math.PI / 2),
        whiteFurMat,
      );
      belly.position.set(0, legH + 0.04, 0.05);
      bodyGroup.add(belly);
    }

    // 4 Muscular Feline Stride Legs with Rounded Paws
    const legs: THREE.Object3D[] = [];
    const upperGeo = track(new THREE.CylinderGeometry(0.13, 0.095, 0.44, 8)).translate(0, -0.22, 0);
    const lowerGeo = track(new THREE.CylinderGeometry(0.088, 0.075, 0.36, 8)).translate(0, -0.62, 0);
    const pawGeo = track(new THREE.SphereGeometry(0.1, 8, 6)).scale(1.0, 0.55, 1.35).translate(0, -0.78, -0.04);
    for (const [lx, lz] of [
      [-0.27, -0.52],
      [0.27, -0.52],
      [-0.26, 0.56],
      [0.26, 0.56],
    ]) {
      const lp = new THREE.Group();
      lp.position.set(lx, legH + 0.06, lz);
      const u = new THREE.Mesh(upperGeo, coat);
      u.castShadow = !isSoftwareGl;
      lp.add(u, new THREE.Mesh(lowerGeo, coat), new THREE.Mesh(pawGeo, species === 'tiger' ? whiteFurMat : coat));
      bodyGroup.add(lp);
      legs.push(lp);
    }

    // Sculpted Feline Head, Broad Muzzle, Rounded Ears & Optional Layered Lion Mane
    const headGroup = new THREE.Group();
    headGroup.position.set(0, legH + 0.38, -0.84);
    bodyGroup.add(headGroup);

    if (hasMane) {
      const maneOuter = new THREE.Mesh(
        track(new THREE.DodecahedronGeometry(0.54, 1)).scale(0.98, 1.12, 0.92),
        lionManeMat,
      );
      maneOuter.position.set(0, 0.04, 0.08);
      maneOuter.castShadow = !isSoftwareGl;
      headGroup.add(maneOuter);

      const maneChest = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.42, 10, 8)).scale(0.95, 1.05, 0.85),
        lionManeMat,
      );
      maneChest.position.set(0, -0.24, 0.16);
      headGroup.add(maneChest);
    }

    const skull = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.27, 10, 8)).scale(1.05, 0.96, 1.14),
      coat,
    );
    skull.position.set(0, 0.06, -0.12);
    headGroup.add(skull);

    const muzzle = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.24, 0.18, 0.24)),
      species === 'tiger' ? whiteFurMat : coat,
    );
    muzzle.position.set(0, -0.02, -0.36);
    headGroup.add(muzzle);

    const nose = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 7, 6)), hoofMat);
    nose.position.set(0, 0.03, -0.48);
    headGroup.add(nose);

    let leftEar: THREE.Object3D | undefined;
    let rightEar: THREE.Object3D | undefined;
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.scale.setScalar(1.1);
      eye.position.set(sx * 0.13, 0.1, -0.34);
      headGroup.add(eye);

      const ear = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.085, 8, 6)).scale(1.0, 1.0, 0.55),
        coat,
      );
      ear.position.set(sx * 0.22, 0.26, -0.08);
      headGroup.add(ear);
      if (sx < 0) leftEar = ear;
      else rightEar = ear;
    }

    // Long Curved Swishing Feline Tail
    const tailGroup = new THREE.Group();
    tailGroup.position.set(0, legH + 0.25, 0.84);
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.25, 0.35),
      new THREE.Vector3(0, -0.38, 0.72),
      new THREE.Vector3(0, -0.18, 0.96),
    ]);
    const tailMesh = new THREE.Mesh(
      track(new THREE.TubeGeometry(tailCurve, 10, 0.048, 6, false)),
      coat,
    );
    const tailTip = new THREE.Mesh(track(new THREE.SphereGeometry(0.085, 7, 7)), hoofMat);
    tailTip.position.set(0, -0.16, 0.98);
    tailGroup.add(tailMesh, tailTip);
    bodyGroup.add(tailGroup);

    return { species, root: g, bodyGroup, headGroup, legs, tailGroup, leftEar, rightEar };
  };

  // =========================================================================
  // SPAWN FULL LIVING FOREST ECOSYSTEM ACROSS THE VALLEY
  // =========================================================================
  const actors: WildlifeActor[] = [];

  const speciesBodyRadius = (sp: AnimalSpecies): number => {
    switch (sp) {
      case 'rabbit':
        return 0.45;
      case 'fox':
        return 0.68;
      case 'deer':
        return 0.95;
      case 'lion':
      case 'tiger':
        return 1.2;
      case 'elephant':
        return 2.15;
      case 'trex_run':
      case 'trex_anim':
        return 2.8;
      case 'mamen_dragon':
        return 4.5;
      case 'godzilla':
        return 8.5;
      case 'kurama':
        return 9.5;
    }
  };

  const registerActor = (
    built: BuiltActorRig,
    x: number,
    z: number,
    opts: { pathFollower: boolean; timid: boolean; scale?: number },
  ) => {
    const scale = opts.scale ?? 1.0;
    built.root.scale.setScalar(scale);
    const y = terrainHeightAt(x, z);
    built.root.position.set(x, y, z);
    root.add(built.root);

    actors.push({
      ...built,
      homeX: x,
      homeZ: z,
      x,
      z,
      velX: 0,
      velZ: 0,
      heading: rng() * Math.PI * 2,
      speed: 0,
      targetX: x,
      targetZ: z,
      fleePath: [
        { x, z },
        { x, z },
      ],
      fleeWaypointIdx: 0,
      replanCooldown: 0,
      state: 'idle',
      stateTimer: 2.2 + rng() * 4.0,
      idleVariant: Math.floor(rng() * 3),
      idleSubTimer: 2.4 + rng() * 2.8,
      walkPhase: rng() * Math.PI * 2,
      hopHeight: 0,
      bodyRadius: speciesBodyRadius(built.species) * scale,
      pathFollower: opts.pathFollower,
      timid: opts.timid,
      scale,
    });
  };

  // C) Real GLB Red Foxes & Prehistoric Dinosaurs (loaded asynchronously with skeletal animations)
  let disposed = false;
  const glbMixers: THREE.AnimationMixer[] = [];

  const switchActorAction = (
    a: WildlifeActor,
    clipName: string,
    fadeDuration = 0.3,
    timeScale = 1.0,
  ) => {
    if (!a.actions) return;
    const next = a.actions[clipName];
    if (!next) return;
    next.timeScale = timeScale;
    if (a.activeActionName === clipName && a.activeAction === next) return;
    next.reset().setEffectiveWeight(1).play();
    if (a.activeAction && a.activeAction !== next) {
      a.activeAction.crossFadeTo(next, fadeDuration, true);
    }
    a.activeAction = next;
    a.activeActionName = clipName;
  };

  interface GlbSpeciesConfig {
    url: string;
    species: AnimalSpecies;
    targetHeight: number;
    yawOffset: number;
    shadowSize: [number, number];
    timid: boolean;
    outsideFence?: boolean;
    spawns: [number, number, number?][]; // [x, z, scaleMultiplier]
    defaultClip: string;
  }

  const glbConfigs: GlbSpeciesConfig[] = [
    {
      // Fox is smaller than both T-Rex models
      url: '/wildlife/fox.glb',
      species: 'fox',
      targetHeight: 1.1,
      yawOffset: Math.PI,
      shadowSize: [1.0, 1.7],
      timid: true,
      spawns: [
        [-26, -12, 1.0],
        [24, 18, 1.05],
        [-56, -8, 0.95],
        [48, 12, 1.0],
      ],
      defaultClip: 'Fox_Idle',
    },
    {
      // T-Rex (running loop + roar/bite/tail-attack/idle)
      url: '/wildlife/trex_running.glb',
      species: 'trex_run',
      targetHeight: 4.8,
      yawOffset: Math.PI,
      shadowSize: [4.2, 8.2],
      timid: false,
      spawns: [
        [62, -6, 1.0],
        [-66, 4, 1.06],
      ],
      defaultClip: 'idle',
    },
    {
      // T-Rex Animated (Idle, Walk, Run, Attack)
      url: '/wildlife/trex_animated.glb',
      species: 'trex_anim',
      targetHeight: 4.6,
      yawOffset: Math.PI,
      shadowSize: [4.0, 8.0],
      timid: false,
      spawns: [
        [22, 58, 1.0],
        [-18, -56, 1.04],
      ],
      defaultClip: '01_Idle',
    },
    {
      // Mamen River Dragon — noticeably bigger than both T-Rex models, placed far from portfolio sections
      url: '/wildlife/mamen_river_dragon.glb',
      species: 'mamen_dragon',
      targetHeight: 10.5,
      yawOffset: Math.PI,
      shadowSize: [7.5, 16.0],
      timid: false,
      spawns: [
        [6, -68, 1.0],
        [-4, 68, 1.08],
      ],
      defaultClip: 'Bip001|Take 001|BaseLayer',
    },
    {
      // Huge Kaiju Godzilla — colossal size, circles freely around outside the wooden fence
      url: '/wildlife/godzilla.glb',
      species: 'godzilla',
      targetHeight: 48.0,
      yawOffset: Math.PI,
      shadowSize: [34.0, 56.0],
      timid: false,
      outsideFence: true,
      spawns: [[132, -24, 1.0]],
      defaultClip: 'Armature|ArmatureAction',
    },
    {
      // Huge Nine-Tailed Fox Kurama — colossal size, stays outside fence and looks into portfolio
      url: '/wildlife/kurama.glb',
      species: 'kurama',
      targetHeight: 34.0,
      yawOffset: Math.PI,
      shadowSize: [38.0, 48.0],
      timid: false,
      outsideFence: true,
      spawns: [[-162, 32, 1.0]],
      defaultClip: 'Armature|run',
    },
  ];

  const glbLoader = createConfiguredGltfLoader();
  glbLoader.register((parser) => createSpecGlossPlugin(parser));

  const speciesLabelMap: Record<string, string> = {
    kurama: 'Loading Kurama...',
    fox: 'Loading woodland foxes...',
    trex_run: 'Loading T-Rex...',
    trex_anim: 'Loading animated T-Rex...',
    mamen_dragon: 'Loading Mamenchisaurus...',
    godzilla: 'Loading Godzilla...',
  };

  for (const cfg of glbConfigs) {
    registerAssetTask(`wildlife-${cfg.species}`, speciesLabelMap[cfg.species] ?? `Loading ${cfg.species}...`);
  }

  const spawnGlbSpecies = async (cfg: GlbSpeciesConfig) => {
    try {
      const gltf = await loadGltfWithRetry(glbLoader, cfg.url);
      if (disposed) return;

      // Measure raw bounding box at rest to normalize height & ground min.y
      gltf.scene.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(gltf.scene);
      const rawSize = new THREE.Vector3();
      const rawCenter = new THREE.Vector3();
      rawBox.getSize(rawSize);
      rawBox.getCenter(rawCenter);

      const baseScale = cfg.targetHeight / Math.max(rawSize.y, 0.01);

      for (let idx = 0; idx < cfg.spawns.length; idx++) {
        if (disposed) return;
        if (idx > 0) await yieldFrames(1);
        const [sx, sz, scaleMul = 1.0] = cfg.spawns[idx];
        const instance = SkeletonUtils.clone(gltf.scene);
        instance.scale.setScalar(baseScale);
        instance.rotation.y = cfg.yawOffset;
        instance.position.set(
          -rawCenter.x * baseScale * (cfg.yawOffset === Math.PI ? -1 : 1),
          -rawBox.min.y * baseScale,
          -rawCenter.z * baseScale * (cfg.yawOffset === Math.PI ? -1 : 1),
        );

        instance.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = !isSoftwareGl;
            mesh.receiveShadow = true;
            mesh.frustumCulled = false;
            if (mesh.geometry) track(mesh.geometry);
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) {
              if (m) track(m);
            }
          }
        });

        const actorRoot = new THREE.Group();
        const bodyGroup = new THREE.Group();
        const headGroup = new THREE.Group();
        bodyGroup.add(instance);
        actorRoot.add(bodyGroup);
        addGroundShadow(actorRoot, cfg.shadowSize[0], cfg.shadowSize[1]);

        const mixer = new THREE.AnimationMixer(instance);
        glbMixers.push(mixer);
        const actions: Record<string, THREE.AnimationAction> = {};
        for (const clip of gltf.animations) {
          actions[clip.name] = mixer.clipAction(clip);
        }

        // Keep spawn safely on dry land (or outside the wooden fence for giant monsters)
        let spawnX = sx;
        let spawnZ = sz;
        if (!cfg.outsideFence && !isSafeDryLand(spawnX, spawnZ, 3.5)) {
          const side = Math.sign(spawnX - riverCenterX(spawnZ)) || 1;
          spawnX = riverCenterX(spawnZ) + side * (riverHalfWidth(spawnZ) + 6.5);
        }

        const built: BuiltActorRig = {
          species: cfg.species,
          root: actorRoot,
          bodyGroup,
          headGroup,
          legs: [],
        };
        registerActor(built, spawnX, spawnZ, {
          pathFollower: false,
          timid: cfg.timid,
          scale: scaleMul,
        });

        const actor = actors[actors.length - 1];
        actor.isGlb = true;
        actor.mixer = mixer;
        actor.actions = actions;
        actor.outsideFence = Boolean(cfg.outsideFence);
        if (cfg.outsideFence) {
          actor.state = 'wandering';
          actor.stateTimer = 11.0 + idx * 2.0;
        }
        if (cfg.species === 'trex_anim') {
          actor.jawBone = instance.getObjectByName('DEF-jaw_3') ?? undefined;
        } else if (cfg.species === 'godzilla') {
          actor.godzillaPower = track(new GodzillaPowerController(instance, root));
        } else if (cfg.species === 'kurama') {
          actor.kuramaPower = track(new KuramaPowerController(instance, root));
        }
        // Start with wandering/default clip staggered so they immediately animate
        const initialClip = actions[cfg.defaultClip]
          ? cfg.defaultClip
          : gltf.animations[0]?.name;
        if (initialClip) {
          switchActorAction(actor, initialClip, 0.01, 1.0);
          // Stagger animation phase so twins don't move in lockstep
          mixer.update((idx * 1.37) % 3.0);
        }
      }
    } catch (err) {
      console.warn(`Failed to load wildlife GLB (${cfg.url}):`, err);
    } finally {
      completeAssetTask(`wildlife-${cfg.species}`);
    }
  };

  // Stream wildlife GLBs through bounded-concurrency queue after critical car/terrain assets are ready
  const orderedGlbConfigs = [...glbConfigs].sort((a, b) => {
    const order: Record<string, number> = {
      kurama: 0,
      fox: 1,
      trex_run: 2,
      trex_anim: 3,
      mamen_dragon: 4,
      godzilla: 5,
    };
    return (order[a.species] ?? 99) - (order[b.species] ?? 99);
  });

  void waitForInitialWorldReady().then(() =>
    Promise.all(
      orderedGlbConfigs.map((cfg) =>
        backgroundGlbQueue.enqueue(async () => {
          if (disposed) {
            completeAssetTask(`wildlife-${cfg.species}`);
            return;
          }
          await yieldFrames(1);
          await spawnGlbSpecies(cfg);
        }),
      ),
    ),
  );

  // =========================================================================
  // 6. REALISTIC DETAILED WOODLAND BIRDS (EAGLES, WHITE HERONS & BLUE JAYS)
  // =========================================================================
  const eagleBodyMat = track(new THREE.MeshStandardMaterial({ color: 0x4b3423, roughness: 0.78 }));
  const eagleHeadMat = track(new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.72 }));
  const beakMat = track(new THREE.MeshStandardMaterial({ color: 0xe6a622, roughness: 0.45 }));
  const heronMat = track(new THREE.MeshStandardMaterial({ color: 0xedf1f2, roughness: 0.75 }));
  const heronTipMat = track(new THREE.MeshStandardMaterial({ color: 0x2c363f, roughness: 0.78 }));
  const jayMat = track(new THREE.MeshStandardMaterial({ color: 0x2b6cb0, roughness: 0.72 }));

  // Sculpted bird parts shared across instances
  const birdTorsoGeo = track(new THREE.SphereGeometry(0.14, 9, 7)).scale(0.85, 0.78, 2.4);
  const birdHeadGeo = track(new THREE.SphereGeometry(0.095, 8, 7));
  const birdBeakGeo = track(new THREE.ConeGeometry(0.036, 0.16, 6)).rotateX(-Math.PI / 2);
  const birdTailGeo = track(new THREE.BoxGeometry(0.32, 0.024, 0.34));
  const innerWingGeo = track(new THREE.BoxGeometry(0.54, 0.032, 0.32)).translate(-0.27, 0, 0);
  const outerWingGeo = track(new THREE.BoxGeometry(0.46, 0.022, 0.22)).translate(-0.23, 0, 0.04);
  const rightInnerWingGeo = track(new THREE.BoxGeometry(0.54, 0.032, 0.32)).translate(0.27, 0, 0);
  const rightOuterWingGeo = track(new THREE.BoxGeometry(0.46, 0.022, 0.22)).translate(0.23, 0, 0.04);

  const birds: RealisticBird[] = [];
  for (let b = 0; b < 10; b++) {
    const kind = b < 3 ? 'eagle' : b < 6 ? 'heron' : 'jay';
    const scale = kind === 'eagle' ? 1.45 : kind === 'heron' ? 1.32 : 0.78;
    const bodyM = kind === 'eagle' ? eagleBodyMat : kind === 'heron' ? heronMat : jayMat;
    const headM = kind === 'eagle' ? eagleHeadMat : kind === 'heron' ? heronMat : jayMat;
    const tipM = kind === 'heron' ? heronTipMat : bodyM;

    const bg = new THREE.Group();
    bg.scale.setScalar(scale);

    bg.add(new THREE.Mesh(birdTorsoGeo, bodyM));

    const head = new THREE.Mesh(birdHeadGeo, headM);
    head.position.set(0, 0.05, -0.34);
    bg.add(head);

    const beak = new THREE.Mesh(birdBeakGeo, beakMat);
    beak.position.set(0, 0.03, -0.47);
    bg.add(beak);

    const tailFan = new THREE.Mesh(birdTailGeo, kind === 'eagle' ? eagleHeadMat : bodyM);
    tailFan.position.set(0, 0.02, 0.42);
    bg.add(tailFan);

    // Two-segment articulated wings (shoulder + wrist bend for authentic soaring/flapping!)
    const leftInnerWing = new THREE.Group();
    leftInnerWing.position.set(-0.09, 0.03, -0.04);
    leftInnerWing.add(new THREE.Mesh(innerWingGeo, bodyM));
    const leftOuterWing = new THREE.Group();
    leftOuterWing.position.set(-0.52, 0, 0);
    leftOuterWing.add(new THREE.Mesh(outerWingGeo, tipM));
    leftInnerWing.add(leftOuterWing);

    const rightInnerWing = new THREE.Group();
    rightInnerWing.position.set(0.09, 0.03, -0.04);
    rightInnerWing.add(new THREE.Mesh(rightInnerWingGeo, bodyM));
    const rightOuterWing = new THREE.Group();
    rightOuterWing.position.set(0.52, 0, 0);
    rightOuterWing.add(new THREE.Mesh(rightOuterWingGeo, tipM));
    rightInnerWing.add(rightOuterWing);

    bg.add(leftInnerWing, rightInnerWing);
    root.add(bg);

    birds.push({
      root: bg,
      leftInnerWing,
      leftOuterWing,
      rightInnerWing,
      rightOuterWing,
      tailFan,
      centerX: kind === 'heron' ? riverCenterX((rng() - 0.5) * 90) : (rng() - 0.5) * 96,
      centerZ: (rng() - 0.5) * 96,
      orbitRadius: kind === 'eagle' ? 22 + rng() * 26 : 12 + rng() * 22,
      altitude: kind === 'eagle' ? 20 + rng() * 14 : kind === 'heron' ? 8 + rng() * 8 : 7 + rng() * 9,
      angle: rng() * Math.PI * 2,
      angularSpeed: (rng() > 0.5 ? 1 : -1) * (kind === 'jay' ? 0.34 + rng() * 0.2 : 0.16 + rng() * 0.14),
      flapPhase: rng() * Math.PI * 2,
      flapRate: kind === 'jay' ? 11.5 : kind === 'heron' ? 5.6 : 4.8,
      glideBias: kind === 'eagle' ? 0.55 : 0.2,
    });
  }

  // =========================================================================
  // STEERING PATHFINDING HELPERS (ZERO-GC SAFE ESCAPE CORRIDOR & OBSTACLE AVOIDANCE)
  // =========================================================================
  const OUTER_FENCE_MIN_R = WORLD_PLAY_RADIUS + 24; // 128m
  const OUTER_FENCE_MAX_R = WORLD_PLAY_RADIUS + 46; // 150m
  const getOuterMinR = (sp: AnimalSpecies) =>
    sp === 'kurama' ? WORLD_PLAY_RADIUS + 60 : OUTER_FENCE_MIN_R; // Kurama: 164m..188m
  const getOuterMaxR = (sp: AnimalSpecies) =>
    sp === 'kurama' ? WORLD_PLAY_RADIUS + 84 : OUTER_FENCE_MAX_R;
  const isSafeOuterRing = (x: number, z: number): boolean => {
    const r = Math.hypot(x, z);
    return r >= OUTER_FENCE_MIN_R && r <= OUTER_FENCE_MAX_R;
  };

  const isSafeDryLand = (x: number, z: number, margin = 2.4): boolean => {
    if (Math.hypot(x, z) > WORLD_PLAY_RADIUS - 5.5) return false;
    return Math.abs(x - riverCenterX(z)) > riverHalfWidth(z) + margin;
  };

  const countPathObstacles = (x0: number, z0: number, x1: number, z1: number, pad: number): number => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 0.01) return 0;
    let hits = 0;
    for (let k = 0; k < obstacles.length; k++) {
      const o = obstacles[k];
      const t = THREE.MathUtils.clamp(((o.x - x0) * dx + (o.z - z0) * dz) / lenSq, 0, 1);
      const px = x0 + dx * t;
      const pz = z0 + dz * t;
      const minD = o.radius + pad;
      const ddx = o.x - px;
      const ddz = o.z - pz;
      if (ddx * ddx + ddz * ddz < minD * minD) hits++;
    }
    return hits;
  };

  /**
   * Plans a 2-waypoint escape path away from the vehicle into dense forest foliage,
   * staying on the animal's side of the river and routing around riverbanks or obstacles.
   */
  const planFleePath = (a: WildlifeActor, playerX: number, playerZ: number) => {
    const awayX = a.x - playerX;
    const awayZ = a.z - playerZ;
    const awayLen = Math.hypot(awayX, awayZ) || 1;
    const baseDirX = awayX / awayLen;
    const baseDirZ = awayZ / awayLen;
    const animalSide = Math.sign(a.x - riverCenterX(a.z)) || 1;

    let bestX = THREE.MathUtils.clamp(a.x + baseDirX * 26, -86, 86);
    let bestZ = THREE.MathUtils.clamp(a.z + baseDirZ * 26, -86, 86);
    let bestScore = Infinity;

    // 1) Evaluate real forest foliage cover candidates on the same side of the river
    for (let i = 0; i < foliageCovers.length; i += 2) {
      const f = foliageCovers[i];
      if (Math.sign(f.x - riverCenterX(f.z)) !== animalSide) continue;
      if (!isSafeDryLand(f.x, f.z, 2.8)) continue;
      const dToAnimal = Math.hypot(f.x - a.x, f.z - a.z);
      if (dToAnimal < 12 || dToAnimal > 48) continue;
      const dToPlayer = Math.hypot(f.x - playerX, f.z - playerZ);
      if (dToPlayer < 26) continue;
      const dotAway = ((f.x - a.x) * baseDirX + (f.z - a.z) * baseDirZ) / dToAnimal;
      if (dotAway < -0.1) continue;

      const obsPenalty = countPathObstacles(a.x, a.z, f.x, f.z, a.bodyRadius + 0.6) * 5.5;
      const score =
        dToAnimal * 0.7 -
        dotAway * 14.0 -
        Math.min(distanceToTrail(f.x, f.z), 18) * 0.65 -
        Math.min(dToPlayer, 45) * 0.35 +
        obsPenalty;

      if (score < bestScore) {
        bestScore = score;
        bestX = f.x;
        bestZ = f.z;
      }
    }

    // 2) Radial fan fallback if no cover was ideal (e.g., near riverbend or boundary)
    if (bestScore === Infinity) {
      const fanAngles = [0, 0.52, -0.52, 1.05, -1.05, 1.57, -1.57, 2.1, -2.1];
      const baseAngle = Math.atan2(baseDirZ, baseDirX);
      for (let k = 0; k < fanAngles.length; k++) {
        const ang = baseAngle + fanAngles[k];
        const cx = THREE.MathUtils.clamp(a.x + Math.cos(ang) * 26, -86, 86);
        const cz = THREE.MathUtils.clamp(a.z + Math.sin(ang) * 26, -86, 86);
        if (Math.sign(cx - riverCenterX(cz)) !== animalSide) continue;
        if (!isSafeDryLand(cx, cz, 2.8)) continue;
        const obsPenalty = countPathObstacles(a.x, a.z, cx, cz, a.bodyRadius + 0.5) * 6;
        const sc = Math.abs(fanAngles[k]) * 12 + obsPenalty;
        if (sc < bestScore) {
          bestScore = sc;
          bestX = cx;
          bestZ = cz;
        }
      }
    }

    // 3) Construct curved intermediate waypoint (fleePath[0]) if midpoint is close to water or trees
    let midX = (a.x + bestX) * 0.5;
    let midZ = (a.z + bestZ) * 0.5;
    const midRivDelta = midX - riverCenterX(midZ);
    const midRivClear = riverHalfWidth(midZ) + 4.2;
    if (Math.abs(midRivDelta) < midRivClear) {
      midX = riverCenterX(midZ) + animalSide * (midRivClear + 2.5);
    } else if (countPathObstacles(a.x, a.z, bestX, bestZ, a.bodyRadius + 0.8) > 0) {
      // Curve gently laterally around obstacle clusters
      const segX = bestX - a.x;
      const segZ = bestZ - a.z;
      const segLen = Math.hypot(segX, segZ) || 1;
      const perpX = -segZ / segLen;
      const perpZ = segX / segLen;
      const candAX = midX + perpX * 6.0;
      const candAZ = midZ + perpZ * 6.0;
      const candBX = midX - perpX * 6.0;
      const candBZ = midZ - perpZ * 6.0;
      if (isSafeDryLand(candAX, candAZ, 2.5) && countPathObstacles(a.x, a.z, candAX, candAZ, a.bodyRadius) <= countPathObstacles(a.x, a.z, candBX, candBZ, a.bodyRadius)) {
        midX = candAX;
        midZ = candAZ;
      } else if (isSafeDryLand(candBX, candBZ, 2.5)) {
        midX = candBX;
        midZ = candBZ;
      }
    }

    a.fleePath[0].x = THREE.MathUtils.clamp(midX, -88, 88);
    a.fleePath[0].z = THREE.MathUtils.clamp(midZ, -88, 88);
    a.fleePath[1].x = bestX;
    a.fleePath[1].z = bestZ;
    a.fleeWaypointIdx = 0;
    a.targetX = bestX;
    a.targetZ = bestZ;
    a.replanCooldown = 0.85;
  };

  // Helper: Relocate a far-behind path-follower deer/rabbit near the player's upcoming road edge
  const trySpawnNearPlayerPath = (
    a: WildlifeActor,
    playerX: number,
    playerZ: number,
    playerHeading: number,
    idx: number,
  ) => {
    const fwdX = -Math.sin(playerHeading);
    const fwdZ = -Math.cos(playerHeading);
    const sideSign = idx % 2 === 0 ? 1 : -1;
    const sideX = Math.cos(playerHeading) * sideSign;
    const sideZ = -Math.sin(playerHeading) * sideSign;

    const aheadDist = 34 + (idx % 4) * 7;
    const lateralDist = 7 + (idx % 3) * 3.5;
    const cx = THREE.MathUtils.clamp(playerX + fwdX * aheadDist + sideX * lateralDist, -86, 86);
    const cz = THREE.MathUtils.clamp(playerZ + fwdZ * aheadDist + sideZ * lateralDist, -86, 86);

    if (isSafeDryLand(cx, cz, 3.2)) {
      a.x = cx;
      a.z = cz;
      a.velX = 0;
      a.velZ = 0;
      a.homeX = cx;
      a.homeZ = cz;
      a.targetX = cx + sideX * 3;
      a.targetZ = cz + sideZ * 3;
      a.state = 'idle';
      a.stateTimer = 2.5 + (idx % 3);
      a.speed = 0;
    }
  };

  // Reusable steering accumulator (zero allocations per frame!)
  const steerOut = { x: 0, z: 0 };

  const computeSteeringForce = (
    a: WildlifeActor,
    actorIdx: number,
    goalX: number,
    goalZ: number,
    playerX: number,
    playerZ: number,
    distPlayer: number,
    isFlee: boolean,
  ) => {
    let fx = 0;
    let fz = 0;

    // 1. Seek active waypoint / roam goal
    const gx = goalX - a.x;
    const gz = goalZ - a.z;
    const gLen = Math.hypot(gx, gz) || 1;
    fx += (gx / gLen) * (isFlee ? 1.45 : 1.0);
    fz += (gz / gLen) * (isFlee ? 1.45 : 1.0);

    // 2. Direct vehicle flee repulsion (forces animal dynamically away from vehicle position)
    if (isFlee && distPlayer < 30) {
      const awayX = (a.x - playerX) / Math.max(distPlayer, 0.25);
      const awayZ = (a.z - playerZ) / Math.max(distPlayer, 0.25);
      const urgency = THREE.MathUtils.clamp(1.0 - distPlayer / 30, 0, 1);
      const fleeWeight = 1.15 + urgency * 2.1;
      fx += awayX * fleeWeight;
      fz += awayZ * fleeWeight;
    }

    // 3. Static obstacle avoidance steering (trees, boulders, cliffs, barns)
    const avoidRange = a.bodyRadius + (isFlee ? 2.6 : 1.8);
    for (let k = 0; k < obstacles.length; k++) {
      const o = obstacles[k];
      const ox = a.x - o.x;
      const oz = a.z - o.z;
      const minSep = o.radius + avoidRange;
      const distSq = ox * ox + oz * oz;
      if (distSq < minSep * minSep && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const push = (1.0 - dist / minSep) * (isFlee ? 3.2 : 2.1);
        const nx = ox / dist;
        const nz = oz / dist;
        fx += nx * push;
        fz += nz * push;
        // Slight tangential slide so animals curve cleanly around trunks instead of head-on stalling
        const cross = nx * gz - nz * gx;
        const side = cross >= 0 ? 1 : -1;
        fx += -nz * side * push * 0.45;
        fz += nx * side * push * 0.45;
      }
    }

    // 4. Riverbank avoidance & tangential bank-following steering
    const rCenter = riverCenterX(a.z);
    const rHalf = riverHalfWidth(a.z);
    const bankDelta = a.x - rCenter;
    const bankDist = Math.abs(bankDelta) - rHalf;
    const bankSafe = 3.6;
    if (bankDist < bankSafe) {
      const side = bankDelta >= 0 ? 1 : -1;
      const bankUrgency = THREE.MathUtils.clamp((bankSafe - bankDist) / bankSafe, 0, 1.5);
      fx += side * bankUrgency * 3.4;
      // Tangent push away from player along the riverbank so fleeing animals run along the shore!
      const alongZ = isFlee ? Math.sign(a.z - playerZ) || 1 : Math.sign(gz) || 1;
      fz += alongZ * bankUrgency * 1.15;
    }

    // 5. Perimeter containment steering (inner valley vs outside-the-fence monster ring)
    const rad = Math.hypot(a.x, a.z);
    if (a.outsideFence) {
      const minR = getOuterMinR(a.species);
      const maxR = getOuterMaxR(a.species);
      if (rad < minR + 4 && rad > 0.1) {
        const pushOut = ((minR + 4 - rad) / 6.0) * 4.5;
        fx += (a.x / rad) * pushOut;
        fz += (a.z / rad) * pushOut;
      } else if (rad > maxR - 6 && rad > 0.1) {
        const pullIn = ((rad - (maxR - 6)) / 6.0) * 3.5;
        fx -= (a.x / rad) * pullIn;
        fz -= (a.z / rad) * pullIn;
      }
    } else {
      const maxRad = WORLD_PLAY_RADIUS - 7.5;
      if (rad > maxRad && rad > 0.1) {
        const pull = ((rad - maxRad) / 7.5) * 3.2;
        fx -= (a.x / rad) * pull;
        fz -= (a.z / rad) * pull;
      }
    }

    // 6. Neighbor animal separation steering (prevents herds from clipping into each other)
    for (let j = 0; j < actors.length; j++) {
      if (j === actorIdx) continue;
      const other = actors[j];
      const sepDist = (a.bodyRadius + other.bodyRadius) * 1.35;
      const dx = a.x - other.x;
      const dz = a.z - other.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < sepDist * sepDist && dSq > 0.0001) {
        const d = Math.sqrt(dSq);
        const rep = (1.0 - d / sepDist) * 1.65;
        fx += (dx / d) * rep;
        fz += (dz / d) * rep;
      }
    }

    const fLen = Math.hypot(fx, fz);
    if (fLen > 0.001) {
      steerOut.x = fx / fLen;
      steerOut.z = fz / fLen;
    } else {
      steerOut.x = -Math.sin(a.heading);
      steerOut.z = -Math.cos(a.heading);
    }
  };

  // =========================================================================
  // PER-FRAME LIVING ECOSYSTEM BEHAVIOR UPDATE (ZERO GC)
  // =========================================================================
  const update = (
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    playerHeading: number,
    vehicleNoiseRadius: number,
    hornPulseActive: boolean,
    envPreset: EnvironmentPreset = 'sakura',
    nightFactor = 0,
    thunderFlash = 0,
  ) => {
    const isRain = envPreset === 'rainy';
    const isSnow = envPreset === 'snowfall';
    const isNight = nightFactor > 0.55;
    const thunderStartle = isRain && thunderFlash > 0.55;
    let godzillaActor: WildlifeActor | undefined;
    let kuramaActor: WildlifeActor | undefined;
    for (let k = 0; k < actors.length; k++) {
      const act = actors[k];
      if (act.species === 'godzilla') godzillaActor = act;
      else if (act.species === 'kurama') kuramaActor = act;
    }

    // 1. Update all forest animals with steering flee pathfinding & unique per-species idle animations
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      const distPlayer = Math.hypot(a.x - playerX, a.z - playerZ);
      const maxVisibleDist = a.outsideFence ? 450 : 145;
      a.root.visible = distPlayer <= maxVisibleDist;
      if (a.replanCooldown > 0) a.replanCooldown -= dt;

      // Dynamically recycle path-side deer & rabbits ahead of the player's path when left far behind
      if (a.pathFollower && distPlayer > 82 && a.state !== 'flee') {
        trySpawnNearPlayerPath(a, playerX, playerZ, playerHeading, i);
      }

      // Threat & Noise detection -> triggers 'alert' or 'flee' state across all species
      const fleeTriggerRange = a.timid
        ? vehicleNoiseRadius * (hornPulseActive ? 1.48 : 1.05)
        : hornPulseActive
          ? Math.max(18.5, vehicleNoiseRadius * 0.72)
          : Math.max(13.0, vehicleNoiseRadius * 0.48);

      const alertTriggerRange = a.timid ? fleeTriggerRange * 1.38 : fleeTriggerRange * 1.35;

      const hornNearby = hornPulseActive && distPlayer < 130;
      const powerActive = a.godzillaPower
        ? a.godzillaPower.tickState(dt, elapsed, a.x, hornNearby)
        : a.kuramaPower
          ? a.kuramaPower.tickState(dt, elapsed, a.z, hornNearby)
          : false;

      if (powerActive) {
        // Godzilla & Kurama plant firmly and do NOT move while firing along their outer path
        a.speed = 0;
        a.velX = 0;
        a.velZ = 0;
        // If facing inward toward the portfolio, turn smoothly to the outer walking tangent
        const fwdX = -Math.sin(a.heading);
        const fwdZ = -Math.cos(a.heading);
        const dotInward = fwdX * -a.x + fwdZ * -a.z;
        if (dotInward > 0) {
          const curAng = Math.atan2(a.z, a.x);
          const tangentHeading = Math.atan2(Math.sin(curAng), -Math.cos(curAng));
          let diff = tangentHeading - a.heading;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          a.heading += diff * Math.min(1, dt * 6.0);
        }
      } else if (a.species === 'mamen_dragon') {
        // Mamen River Dragon stands in place and performs its animations/actions without wandering or fleeing
        a.speed = 0;
        a.velX = 0;
        a.velZ = 0;
        a.state = distPlayer < 26 ? 'alert' : 'idle';
      } else if (a.outsideFence) {
        // Huge monsters outside the wooden fence: react to nearby player or horn, never flee inside
        const alertRange = hornPulseActive ? 85 : 52;
        if (distPlayer < alertRange && a.replanCooldown <= 0 && a.state !== 'alert') {
          a.state = 'alert';
          a.stateTimer = 3.0;
          a.replanCooldown = 14.0;
          a.idleVariant = (a.idleVariant + 1) % 3;
        }
      } else if (distPlayer < fleeTriggerRange) {
        if (a.state !== 'flee') {
          a.state = 'flee';
          a.stateTimer = a.timid ? 4.8 : 3.8;
          planFleePath(a, playerX, playerZ);
          // Herd cohesion: alert nearby same-species herd mates to flee together
          if (a.species === 'deer' || a.species === 'elephant') {
            for (let h = 0; h < actors.length; h++) {
              if (h === i) continue;
              const mate = actors[h];
              if (mate.species === a.species && mate.state !== 'flee') {
                if (Math.hypot(mate.x - a.x, mate.z - a.z) < 16.5) {
                  mate.state = 'flee';
                  mate.stateTimer = mate.timid ? 4.2 : 3.2;
                  planFleePath(mate, playerX, playerZ);
                }
              }
            }
          }
        } else if (distPlayer < 16 && a.replanCooldown <= 0) {
          // Dynamically replan escape corridor if the vehicle actively pursues the animal
          planFleePath(a, playerX, playerZ);
          a.stateTimer = Math.max(a.stateTimer, 3.2);
        }
      } else if (thunderStartle && distPlayer < 95 && a.replanCooldown <= 0) {
        // Sudden thunderclap startles wildlife: timid species bolt for cover, larger ones snap alert
        if (a.timid && a.state !== 'flee') {
          a.state = 'flee';
          a.stateTimer = 3.2;
          planFleePath(a, playerX, playerZ);
        } else if (a.state === 'idle') {
          a.state = 'alert';
          a.stateTimer = 1.6;
        }
      } else if (distPlayer < alertTriggerRange && a.state === 'idle') {
        a.state = 'alert';
        a.stateTimer = 0.95;
      } else if (a.timid && !a.outsideFence && a.state !== 'flee') {
        // Predator-prey awareness: deer & rabbits bolt if a predator prowls nearby
        for (let pIdx = 0; pIdx < actors.length; pIdx++) {
          const pred = actors[pIdx];
          if (
            pred.species === 'lion' ||
            pred.species === 'tiger' ||
            pred.species === 'fox'
          ) {
            if (Math.hypot(pred.x - a.x, pred.z - a.z) < 15.0) {
              a.state = 'flee';
              a.stateTimer = 3.6;
              planFleePath(a, pred.x, pred.z);
              break;
            }
          }
        }
      }

      // Reset body posture offsets smoothly unless overridden by species-specific idle
      let desiredBodyY = 0;
      let desiredBodyRotX = 0;
      let desiredBodyRotZ = 0;
      let desiredHeadRotX = 0;
      let desiredHeadRotY = 0;
      let desiredHeadRotZ = 0;

      // Execute current behavior state (skip movement when Godzilla/Kurama are using powers)
      if (powerActive) {
        // Stand planted on ground while unleashing power
      } else if (a.state === 'idle') {
        a.stateTimer -= dt;
        a.idleSubTimer -= dt;
        if (a.idleSubTimer <= 0) {
          a.idleVariant = (a.idleVariant + 1) % 3;
          a.idleSubTimer = 2.6 + ((i * 0.73 + elapsed * 0.17) % 2.8);
        }

        a.speed = THREE.MathUtils.damp(a.speed, 0, 6.5, dt);
        a.velX = THREE.MathUtils.damp(a.velX, 0, 6.5, dt);
        a.velZ = THREE.MathUtils.damp(a.velZ, 0, 6.5, dt);
        a.hopHeight = THREE.MathUtils.damp(a.hopHeight, 0, 12, dt);

        // UNIQUE PER-SPECIES IDLE ANIMATIONS
        const t = elapsed + i * 1.91;
        const nearRiver =
          Math.abs(a.x - riverCenterX(a.z)) < riverHalfWidth(a.z) + 4.5;
        if (isSnow && a.idleVariant === 2) {
          // Occasional gentle head shake to shed falling snow
          desiredHeadRotZ = Math.sin(t * 14.0) * 0.16 * Math.max(0, Math.sin(t * 1.2));
        }
        if (a.species === 'deer') {
          if (nearRiver && a.idleVariant === 0) {
            // Drinking cautiously at the riverbank
            desiredHeadRotX = 0.78 + Math.sin(t * 2.6) * 0.06;
            desiredHeadRotY = Math.sin(t * 0.6) * 0.1;
          } else if (a.idleVariant === 0) {
            // Grazing clover: deep head dip with rhythmic nibbling chew
            desiredHeadRotX = 0.62 + Math.sin(t * 4.4) * 0.08;
            desiredHeadRotY = Math.sin(t * 0.9) * 0.18;
          } else if (a.idleVariant === 1) {
            // Woodland listening scan: head held high, scanning side to side with ear twitches
            desiredHeadRotX = -0.14 + Math.sin(t * 1.4) * 0.04;
            desiredHeadRotY = Math.sin(t * 1.25) * 0.56;
          } else {
            // Side flank check & subtle shoulder breath
            desiredHeadRotX = 0.22;
            desiredHeadRotY = Math.sin(t * 0.85) * 0.44;
            desiredHeadRotZ = Math.sin(t * 1.3) * 0.12;
          }
          if (a.leftEar && a.rightEar) {
            const flickL = Math.pow(Math.max(0, Math.sin(t * 2.7)), 6) * 0.38;
            const flickR = Math.pow(Math.max(0, Math.cos(t * 2.3)), 6) * 0.38;
            a.leftEar.rotation.z = 0.52 + flickL;
            a.rightEar.rotation.z = -0.52 - flickR;
            a.leftEar.rotation.x = -0.2 + Math.sin(t * 1.8) * 0.12;
            a.rightEar.rotation.x = -0.2 - Math.cos(t * 1.6) * 0.12;
          }
          if (a.tailGroup) {
            const tailFlick = Math.pow(Math.max(0, Math.sin(t * 1.9)), 8) * 0.55;
            a.tailGroup.rotation.x = 0.12 + tailFlick;
            a.tailGroup.rotation.y = Math.sin(t * 4.5) * 0.18 * tailFlick;
          }
        } else if (a.species === 'rabbit') {
          if (a.idleVariant === 0) {
            // Upright lookout sit on hind haunches + rapid cute nose-sniff bob!
            desiredBodyRotX = -0.44;
            desiredBodyY = 0.09;
            desiredHeadRotX = 0.28 + Math.sin(t * 10.5) * 0.08;
            desiredHeadRotY = Math.sin(t * 1.8) * 0.35;
          } else if (a.idleVariant === 1) {
            // Ground clover nibble crouch
            desiredBodyRotX = 0.14;
            desiredHeadRotX = 0.34 + Math.sin(t * 7.8) * 0.09;
          } else {
            // Grooming head-tilt & occasional tiny playful idle twitch-hop
            desiredBodyRotX = -0.18;
            desiredHeadRotZ = Math.sin(t * 3.8) * 0.26;
            const microHop = Math.pow(Math.max(0, Math.sin(t * 2.1)), 12);
            a.hopHeight = microHop * 0.16;
          }
          if (a.leftEar && a.rightEar) {
            // Independent expressive long-ear swivels
            a.leftEar.rotation.x = -0.06 + Math.sin(t * 3.1) * 0.22;
            a.rightEar.rotation.x = -0.06 + Math.cos(t * 2.6) * 0.22;
            a.leftEar.rotation.z = 0.16 + Math.sin(t * 2.2) * 0.16;
            a.rightEar.rotation.z = -0.16 - Math.cos(t * 2.5) * 0.16;
          }
        } else if (a.species === 'fox') {
          if (a.idleVariant === 0) {
            // Signature curious fox head-tilt & alert crouch
            desiredBodyY = -0.04;
            desiredHeadRotX = -0.06;
            desiredHeadRotY = Math.sin(t * 1.3) * 0.32;
            desiredHeadRotZ = Math.sin(t * 1.1) * 0.34;
          } else if (a.idleVariant === 1) {
            // Ground scent-tracking sniff sweep
            desiredHeadRotX = 0.44 + Math.sin(t * 5.2) * 0.06;
            desiredHeadRotY = Math.sin(t * 1.7) * 0.45;
          } else {
            // Playful tail-watch glance over shoulder
            desiredHeadRotY = Math.sin(t * 0.9) * 0.58;
            desiredBodyRotZ = Math.sin(t * 0.9) * 0.06;
          }
          if (a.leftEar && a.rightEar) {
            a.leftEar.rotation.z = 0.2 + Math.sin(t * 3.4) * 0.14;
            a.rightEar.rotation.z = -0.2 - Math.cos(t * 3.1) * 0.14;
          }
          if (a.tailGroup) {
            a.tailGroup.rotation.y = Math.sin(t * 2.6) * 0.46;
            a.tailGroup.rotation.x = Math.sin(t * 1.4) * 0.14;
          }
        } else if (a.species === 'elephant') {
          // Slow majestic weight-shift sway
          desiredBodyRotZ = Math.sin(t * 0.72) * 0.035;
          if (a.idleVariant === 1) {
            // Trumpet salute / high scent check: raises trunk high & flares wide ears!
            desiredHeadRotX = -0.14 + Math.sin(t * 1.2) * 0.05;
            if (a.trunkGroup) {
              a.trunkGroup.rotation.x = THREE.MathUtils.damp(
                a.trunkGroup.rotation.x,
                -0.66 + Math.sin(t * 2.2) * 0.16,
                3.5,
                dt,
              );
              a.trunkGroup.rotation.z = THREE.MathUtils.damp(
                a.trunkGroup.rotation.z,
                Math.sin(t * 1.6) * 0.22,
                3.5,
                dt,
              );
            }
            if (a.leftEar && a.rightEar) {
              const flare = 0.28 + Math.sin(t * 3.2) * 0.24;
              a.leftEar.rotation.y = 0.45 + flare;
              a.rightEar.rotation.y = -0.45 - flare;
            }
          } else {
            // Calm meadow foraging: rhythmic cooling ear fanning & low sweeping trunk swing
            desiredHeadRotX = 0.08 + Math.sin(t * 0.9) * 0.06;
            desiredHeadRotY = Math.sin(t * 0.55) * 0.16;
            if (a.trunkGroup) {
              a.trunkGroup.rotation.x = THREE.MathUtils.damp(
                a.trunkGroup.rotation.x,
                0.22 + Math.sin(t * 1.55) * 0.24,
                3.2,
                dt,
              );
              a.trunkGroup.rotation.z = THREE.MathUtils.damp(
                a.trunkGroup.rotation.z,
                Math.cos(t * 1.15) * 0.34,
                3.2,
                dt,
              );
            }
            if (a.leftEar && a.rightEar) {
              const fan = Math.sin(t * 1.9) * 0.32;
              a.leftEar.rotation.y = 0.42 + fan;
              a.rightEar.rotation.y = -0.42 - fan;
            }
          }
          if (a.tailGroup) {
            a.tailGroup.rotation.y = Math.sin(t * 2.2) * 0.36;
          }
        } else if (a.species === 'lion') {
          if (a.idleVariant === 1) {
            // Regal lion yawn / low roar chin-lift stretch!
            const yawnWave = Math.sin(t * 1.35) * 0.5 + 0.5;
            desiredHeadRotX = -0.34 * yawnWave;
            desiredBodyRotX = 0.06 * yawnWave;
            desiredBodyY = -0.04 * yawnWave;
          } else {
            // Proud territorial horizon scan
            desiredHeadRotX = -0.06 + Math.sin(t * 1.1) * 0.04;
            desiredHeadRotY = Math.sin(t * 0.68) * 0.48;
            desiredBodyY = Math.sin(t * 1.7) * 0.02;
          }
          if (a.leftEar && a.rightEar) {
            const earPerk = Math.sin(t * 1.9) * 0.1;
            a.leftEar.rotation.z = earPerk;
            a.rightEar.rotation.z = -earPerk;
          }
          if (a.tailGroup) {
            // Lazy languid lion tail-tuft flick
            const flick = Math.pow(Math.max(0, Math.sin(t * 1.6)), 4);
            a.tailGroup.rotation.y = Math.sin(t * 2.4) * (0.22 + flick * 0.42);
            a.tailGroup.rotation.x = flick * 0.18;
          }
        } else if (a.species === 'tiger') {
          if (a.idleVariant === 0) {
            // Low predatory stalking crouch & hypnotic S-curve tail wave
            desiredBodyY = -0.15 + Math.sin(t * 1.9) * 0.025;
            desiredBodyRotX = 0.08;
            desiredHeadRotX = 0.12;
            desiredHeadRotY = Math.sin(t * 0.95) * 0.42;
          } else if (a.idleVariant === 1) {
            // Sharp flank check with flattened alert ears
            desiredBodyY = -0.06;
            desiredHeadRotY = Math.sin(t * 1.6) * 0.58;
            desiredHeadRotZ = Math.sin(t * 1.6) * 0.1;
          } else {
            // Deep feline breathing stretch
            desiredBodyRotX = Math.sin(t * 1.2) * 0.08;
            desiredHeadRotX = -0.08;
          }
          if (a.leftEar && a.rightEar) {
            const flatten = a.idleVariant === 0 ? 0.34 : 0.08;
            a.leftEar.rotation.z = flatten + Math.sin(t * 2.5) * 0.08;
            a.rightEar.rotation.z = -flatten - Math.sin(t * 2.5) * 0.08;
          }
          if (a.tailGroup) {
            a.tailGroup.rotation.y = Math.sin(t * 3.1) * 0.52;
            a.tailGroup.rotation.x = Math.cos(t * 1.55) * 0.12;
          }
        }

        // Smoothly turn Kurama inward to gaze into the portfolio area when standing/idling
        if (a.species === 'kurama') {
          a.x += a.velX * dt;
          a.z += a.velZ * dt;
          const inwardHeading = Math.atan2(a.x, a.z);
          let diff = inwardHeading - a.heading;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          a.heading += diff * Math.min(1, dt * 2.2);
        }

        // Transition out of idle into relaxed wandering (except stationary Mamen River Dragon)
        let shouldWake = a.stateTimer <= 0 && a.species !== 'mamen_dragon';
        if (a.species === 'kurama' && godzillaActor) {
          const gAng = Math.atan2(godzillaActor.z, godzillaActor.x);
          const oppAng = gAng + Math.PI;
          const curAng = Math.atan2(a.z, a.x);
          let angDiff = oppAng - curAng;
          while (angDiff > Math.PI) angDiff -= Math.PI * 2;
          while (angDiff < -Math.PI) angDiff += Math.PI * 2;
          shouldWake = angDiff > 0.26;
        }
        if (shouldWake) {
          a.state = 'wandering';
          if (a.outsideFence) {
            const curAng = Math.atan2(a.z, a.x);
            const stepAng = curAng + (i % 2 === 0 ? 1 : -1) * 0.36;
            const ringR = getOuterMinR(a.species) + 8 + (i % 2) * 3;
            a.targetX = Math.cos(stepAng) * ringR;
            a.targetZ = Math.sin(stepAng) * ringR;
            a.stateTimer = a.species === 'kurama' ? 10.5 : 14.0;
          } else if (isRain && a.timid && foliageCovers.length > 0) {
            // In rain, timid wildlife seeks shelter under nearby dense tree canopy
            let bestCover = foliageCovers[0];
            let bestDist = Infinity;
            for (let cIdx = 0; cIdx < foliageCovers.length; cIdx += 3) {
              const fc = foliageCovers[cIdx];
              const d = Math.hypot(fc.x - a.x, fc.z - a.z);
              if (d < bestDist && isSafeDryLand(fc.x, fc.z, 2.2)) {
                bestDist = d;
                bestCover = fc;
              }
            }
            a.targetX = bestCover.x + Math.sin(i * 3.1) * 1.4;
            a.targetZ = bestCover.z + Math.cos(i * 2.7) * 1.4;
            a.stateTimer = 6.0 + (i % 3);
          } else {
            const roamR =
              a.species === 'trex_run' || a.species === 'trex_anim'
                ? 26
                : a.species === 'elephant'
                  ? 24
                  : a.species === 'lion' || a.species === 'tiger'
                    ? 22
                    : a.species === 'rabbit'
                      ? 9
                      : 14;
            const ang = elapsed * 0.43 + i * 2.17;
            const candX = THREE.MathUtils.clamp(a.homeX + Math.cos(ang) * roamR, -88, 88);
            const candZ = THREE.MathUtils.clamp(a.homeZ + Math.sin(ang) * roamR, -88, 88);
            if (isSafeDryLand(candX, candZ, 2.8)) {
              a.targetX = candX;
              a.targetZ = candZ;
            }
            a.stateTimer = 5 + (i % 4);
          }
        }
      } else if (a.state === 'alert') {
        a.stateTimer -= dt;
        a.speed = THREE.MathUtils.damp(a.speed, 0, 8.5, dt);
        a.velX = THREE.MathUtils.damp(a.velX, 0, 8.5, dt);
        a.velZ = THREE.MathUtils.damp(a.velZ, 0, 8.5, dt);
        // Snap head upright & turn toward the approaching vehicle!
        desiredHeadRotX = a.species === 'rabbit' ? -0.1 : -0.22;
        if (a.species === 'rabbit') {
          desiredBodyRotX = -0.42;
          desiredBodyY = 0.08;
        }
        const lookHeading = Math.atan2(-(playerX - a.x), -(playerZ - a.z));
        let diff = lookHeading - a.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        a.heading += diff * Math.min(1, dt * 5.5);

        if (a.tailGroup && a.species === 'deer') {
          a.tailGroup.rotation.x = 1.15;
        }
        if (a.leftEar && a.rightEar && a.species === 'rabbit') {
          a.leftEar.rotation.x = 0.14;
          a.rightEar.rotation.x = 0.14;
        }
        if (a.stateTimer <= 0) {
          if (a.outsideFence) {
            a.state = 'wandering';
            a.stateTimer = 14.0 + (i % 3) * 2.0;
          } else {
            a.state = 'idle';
            a.stateTimer = 2.8 + (i % 3);
          }
        }
      } else if (a.outsideFence) {
        // Keep Kurama & Godzilla on opposite sides of the outer ring with matched angular speeds
        const curAng = Math.atan2(a.z, a.x);
        const minR = getOuterMinR(a.species);
        const maxR = getOuterMaxR(a.species);
        const targetR = THREE.MathUtils.clamp(
          minR + 10.0 + Math.sin(elapsed * 0.14 + i * 2.1) * 6.0,
          minR,
          maxR,
        );

        let walkSpd = a.species === 'godzilla' ? 10.5 : 14.2;
        if (a.species === 'kurama' && godzillaActor) {
          const gAng = Math.atan2(godzillaActor.z, godzillaActor.x);
          let relAng = curAng - gAng;
          while (relAng > Math.PI) relAng -= Math.PI * 2;
          while (relAng < -Math.PI) relAng += Math.PI * 2;
          // If Kurama gets within 125 deg of Godzilla, speed up smoothly to pull back to the opposite side
          if (Math.abs(relAng) < 2.18) {
            walkSpd = 24.5;
          }
        }

        const nextAng = curAng + (walkSpd / targetR) * dt;
        const kuramaDoneRunning = false;

        if (kuramaDoneRunning) {
          a.state = 'idle';
          a.stateTimer = 3.8 + (i % 2) * 1.2;
          a.idleVariant = (a.idleVariant + 1) % 2;
        } else {
          const tx = Math.cos(nextAng) * targetR;
          const tz = Math.sin(nextAng) * targetR;

          const vx = (tx - a.x) / Math.max(dt, 0.001);
          const vz = (tz - a.z) / Math.max(dt, 0.001);
          a.velX = THREE.MathUtils.damp(a.velX, vx, 5.0, dt);
          a.velZ = THREE.MathUtils.damp(a.velZ, vz, 5.0, dt);
          a.speed = Math.hypot(a.velX, a.velZ);

          const nx = a.x + a.velX * dt;
          const nz = a.z + a.velZ * dt;
          const nr = Math.hypot(nx, nz) || 1;
          const clampedR = THREE.MathUtils.clamp(nr, minR, maxR);
          a.x = (nx / nr) * clampedR;
          a.z = (nz / nr) * clampedR;

          // Hard non-collision enforcement between giant monsters
          const MIN_MONSTER_SEP = 50.0;
          for (let j = 0; j < actors.length; j++) {
            if (j === i) continue;
            const other = actors[j];
            if (!other.outsideFence) continue;
            const sx = a.x - other.x;
            const sz = a.z - other.z;
            const sd = Math.hypot(sx, sz);
            if (sd > 0.001 && sd < MIN_MONSTER_SEP) {
              const push = MIN_MONSTER_SEP - sd;
              a.x += (sx / sd) * push;
              a.z += (sz / sd) * push;
              const pr = Math.hypot(a.x, a.z) || 1;
              const prClamped = THREE.MathUtils.clamp(pr, minR, maxR);
              a.x = (a.x / pr) * prClamped;
              a.z = (a.z / pr) * prClamped;
            }
          }

          if (a.speed > 0.25) {
            const desiredHeading = Math.atan2(-a.velX, -a.velZ);
            let diff = desiredHeading - a.heading;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            a.heading += diff * Math.min(1, dt * 2.8);
          }
        }
      } else {
        // 'wandering' OR 'flee' (with waypoint pathfinding + steering behaviors!)
        const isFlee = a.state === 'flee';
        a.stateTimer -= dt;

        // Active path goal
        let goalX = a.targetX;
        let goalZ = a.targetZ;
        if (isFlee) {
          const wp = a.fleePath[a.fleeWaypointIdx];
          goalX = wp.x;
          goalZ = wp.z;
          const distWp = Math.hypot(goalX - a.x, goalZ - a.z);
          if (distWp < 3.4 && a.fleeWaypointIdx < a.fleePath.length - 1) {
            a.fleeWaypointIdx++;
            goalX = a.fleePath[a.fleeWaypointIdx].x;
            goalZ = a.fleePath[a.fleeWaypointIdx].z;
          }
        }

        const distGoal = Math.hypot(goalX - a.x, goalZ - a.z);
        const safeFromPlayer = distPlayer > fleeTriggerRange * 1.42;

        if (isFlee && (distGoal < 2.5 || a.stateTimer <= 0) && safeFromPlayer) {
          // Safely reached cover away from the vehicle -> settle into alert/idle
          a.state = 'idle';
          a.stateTimer = 3.4 + (i % 3);
          a.idleVariant = 1; // Start with vigilant scanning idle after fleeing
          a.homeX = a.x;
          a.homeZ = a.z;
        } else if (!isFlee && (distGoal < 1.8 || a.stateTimer <= 0)) {
          a.state = 'idle';
          a.stateTimer = a.outsideFence ? 2.2 + (i % 2) : 3.0 + ((i * 1.37) % 3.8);
          a.idleVariant = (a.idleVariant + 1) % 3;
        } else {
          // If still fleeing and reached target while vehicle is still close, extend escape path!
          if (isFlee && distGoal < 3.2 && !safeFromPlayer && a.replanCooldown <= 0) {
            planFleePath(a, playerX, playerZ);
            a.stateTimer = Math.max(a.stateTimer, 2.8);
          }

          // Compute combined steering direction (seek + flee repulsion + obstacle/river/boundary/neighbor avoidance)
          computeSteeringForce(a, i, goalX, goalZ, playerX, playerZ, distPlayer, isFlee);

          const baseWalk =
            a.species === 'godzilla'
              ? 5.2
              : a.species === 'kurama'
                ? 6.4
                : a.species === 'mamen_dragon'
                  ? 2.8
                  : a.species === 'trex_run' || a.species === 'trex_anim'
                    ? 3.8
                : a.species === 'elephant'
                  ? 2.2
                  : a.species === 'lion' || a.species === 'tiger'
                    ? 2.95
                    : a.species === 'rabbit'
                      ? 2.45
                      : a.species === 'fox'
                        ? 2.85
                        : 2.15;
          const fleeSpd =
            a.species === 'mamen_dragon'
              ? 4.4
              : a.species === 'trex_run' || a.species === 'trex_anim'
                ? 8.8
                : a.species === 'deer'
                  ? 9.2
                  : a.species === 'rabbit'
                    ? 7.6
                    : a.species === 'fox'
                      ? 8.1
                      : a.species === 'elephant'
                        ? 4.6
                        : 6.4;

          const isPredator =
            a.species === 'fox' || a.species === 'lion' || a.species === 'tiger';
          const weatherWalkMult = isRain
            ? 0.78
            : isSnow
              ? 0.82
              : isNight && isPredator
                ? 1.22
                : isNight && a.timid
                  ? 0.85
                  : 1.0;
          const targetSpd = isFlee ? fleeSpd : baseWalk * weatherWalkMult;
          const steerRate = isFlee ? 6.5 : 3.2;

          a.velX = THREE.MathUtils.damp(a.velX, steerOut.x * targetSpd, steerRate, dt);
          a.velZ = THREE.MathUtils.damp(a.velZ, steerOut.z * targetSpd, steerRate, dt);
          a.speed = Math.hypot(a.velX, a.velZ);

          if (a.speed > 0.18) {
            const desiredHeading = Math.atan2(-a.velX, -a.velZ);
            let diff = desiredHeading - a.heading;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            a.heading += diff * Math.min(1, dt * (isFlee ? 8.5 : 4.2));
          }

          const nx = a.x + a.velX * dt;
          const nz = a.z + a.velZ * dt;

          if (a.outsideFence) {
            if (isSafeOuterRing(nx, nz)) {
              a.x = nx;
              a.z = nz;
            } else {
              // Keep outside the wooden fence: project radially to OUTER_FENCE_MIN_R if needed
              const nr = Math.hypot(nx, nz) || 1;
              const clampedR = THREE.MathUtils.clamp(nr, OUTER_FENCE_MIN_R, OUTER_FENCE_MAX_R);
              a.x = (nx / nr) * clampedR;
              a.z = (nz / nr) * clampedR;
            }
          } else if (isSafeDryLand(nx, nz, 1.55)) {
            a.x = nx;
            a.z = nz;
          } else {
            // Slide smoothly along the riverbank/perimeter instead of abruptly freezing!
            const slideX = a.x + a.velX * dt * 0.2;
            const slideZ = a.z + a.velZ * dt;
            if (isSafeDryLand(slideX, slideZ, 1.55)) {
              a.x = slideX;
              a.z = slideZ;
            } else if (isFlee && a.replanCooldown <= 0) {
              planFleePath(a, playerX, playerZ);
            } else if (!isFlee) {
              a.state = 'idle';
              a.stateTimer = 2.0;
            }
          }

          desiredHeadRotX = isFlee ? -0.15 : 0.03;
          // Bank slightly into sharp fleeing turns for lifelike agility
          if (isFlee && a.species !== 'elephant') {
            desiredBodyRotZ = THREE.MathUtils.clamp((steerOut.x * Math.cos(a.heading) - steerOut.z * Math.sin(a.heading)) * 0.16, -0.18, 0.18);
          }
        }
      }

      // Smoothly blend head & body postures (zero abrupt snapping!)
      a.headGroup.rotation.x = THREE.MathUtils.damp(a.headGroup.rotation.x, desiredHeadRotX, 6.5, dt);
      a.headGroup.rotation.y = THREE.MathUtils.damp(a.headGroup.rotation.y, desiredHeadRotY, 6.5, dt);
      a.headGroup.rotation.z = THREE.MathUtils.damp(a.headGroup.rotation.z, desiredHeadRotZ, 6.5, dt);
      a.bodyGroup.position.y = THREE.MathUtils.damp(a.bodyGroup.position.y, desiredBodyY, 6.5, dt);
      a.bodyGroup.rotation.z = THREE.MathUtils.damp(a.bodyGroup.rotation.z, desiredBodyRotZ, 6.5, dt);

      // Ground placement, terrain slope alignment & species-specific realistic locomotion
      const groundY = terrainHeightAt(a.x, a.z);
      const fwdX = -Math.sin(a.heading);
      const fwdZ = -Math.cos(a.heading);
      const hAhead = terrainHeightAt(a.x + fwdX * 0.65, a.z + fwdZ * 0.65);
      const hBehind = terrainHeightAt(a.x - fwdX * 0.65, a.z - fwdZ * 0.65);
      const terrainSlopePitch = THREE.MathUtils.clamp(Math.atan2(hAhead - hBehind, 1.3), -0.45, 0.45);

      if (a.isGlb && a.mixer) {
        if (a.root.visible) {
          if (distPlayer > 65 && !a.outsideFence) {
            a.mixerAccum = (a.mixerAccum ?? 0) + dt;
            if (a.mixerAccum >= 0.05) {
              a.mixer.update(a.mixerAccum);
              a.mixerAccum = 0;
            }
          } else {
            a.mixer.update(dt);
          }
        }
        const isMoving = a.speed > 0.35;
        const isFast = a.state === 'flee' || a.speed > 4.5;

        if (a.species === 'fox') {
          if (isFast) {
            switchActorAction(a, 'Fox_Run_InPlace', 0.22, 1.05);
          } else if (isMoving) {
            switchActorAction(a, 'Fox_Walk_InPlace', 0.25, 1.0);
          } else if (a.state === 'alert') {
            switchActorAction(a, 'Fox_Idle', 0.22, 1.1);
          } else if (a.idleVariant === 0) {
            switchActorAction(a, 'Fox_Sit2_Idle', 0.35, 1.0);
          } else if (a.idleVariant === 1) {
            switchActorAction(a, 'Fox_Attack_Paws', 0.25, 0.95);
          } else {
            switchActorAction(a, 'Fox_Jump', 0.25, 0.9);
          }
        } else if (a.species === 'trex_run') {
          if (isFast) {
            switchActorAction(a, 'run', 0.24, 1.1);
          } else if (isMoving) {
            switchActorAction(a, 'run', 0.28, 0.65);
          } else if (a.state === 'alert') {
            switchActorAction(a, 'roar', 0.22, 1.0);
          } else if (a.idleVariant === 0) {
            switchActorAction(a, 'roar', 0.3, 0.95);
          } else if (a.idleVariant === 1) {
            switchActorAction(a, 'bite', 0.28, 0.95);
          } else {
            switchActorAction(a, 'attack_tail', 0.3, 0.9);
          }
        } else if (a.species === 'trex_anim') {
          if (isFast) {
            switchActorAction(a, '03_Run', 0.24, 1.05);
          } else if (isMoving) {
            switchActorAction(a, '02_Walk', 0.28, 1.0);
          } else if (a.state === 'alert') {
            switchActorAction(a, '04_Attack', 0.22, 1.0);
          } else if (a.idleVariant === 1) {
            switchActorAction(a, '04_Attack', 0.3, 0.9);
          } else {
            switchActorAction(a, '01_Idle', 0.3, 1.0);
          }
          if (a.jawBone && a.activeActionName === '02_Walk') {
            a.jawBone.quaternion.set(0.085, 0, 0, 0.99638);
          }
        } else if (a.species === 'mamen_dragon') {
          const rate = a.state === 'alert' ? 1.2 : 0.85;
          switchActorAction(a, 'Bip001|Take 001|BaseLayer', 0.25, rate);
        } else if (a.species === 'godzilla') {
          const rate = a.godzillaPower?.isBusy()
            ? 0.25
            : isMoving
              ? 0.85
              : a.state === 'alert'
                ? 1.0
                : 0.72;
          switchActorAction(a, 'Armature|ArmatureAction', 0.25, rate);
        } else if (a.species === 'kurama') {
          if (a.kuramaPower?.isBusy()) {
            const pKind = a.kuramaPower.currentPower;
            const powerClip =
              pKind === 'bijudama'
                ? 'Armature|skill02'
                : pKind === 'blast'
                  ? 'Armature|attack01'
                  : 'Armature|skill01_1';
            switchActorAction(a, powerClip, 0.22, 1.0);
          } else if (isMoving) {
            // Natural quadruped gallop cadence matched to 24.5 m/s patrol speed
            const runRate = THREE.MathUtils.clamp(0.95 * (a.speed / 24.5), 0.65, 1.3);
            switchActorAction(a, 'Armature|run', 0.26, runRate);
          } else if (a.state === 'alert') {
            switchActorAction(a, 'Armature|atstand', 0.28, 0.95);
          } else if (a.idleVariant === 0) {
            switchActorAction(a, 'Armature|stand', 0.34, 0.9);
          } else {
            switchActorAction(a, 'Armature|atstand', 0.34, 0.9);
          }
        }

        a.hopHeight = 0;
        a.bodyGroup.rotation.x = THREE.MathUtils.damp(
          a.bodyGroup.rotation.x,
          terrainSlopePitch * 0.45,
          6,
          dt,
        );
      } else if (a.species === 'rabbit') {
        a.walkPhase += a.speed * dt * 4.2;
        if (a.speed > 0.25) {
          const hopCycle = Math.sin(a.walkPhase);
          const hopSin = Math.max(0, hopCycle);
          a.hopHeight = hopSin * (a.state === 'flee' ? 0.68 : 0.34);
          // Front paws reach forward to land, hind legs kick back on launch
          const frontReach = Math.sin(a.walkPhase - 0.5) * 0.58;
          const hindKick = -Math.sin(a.walkPhase + 0.4) * 0.72;
          a.legs[0].rotation.x = frontReach;
          a.legs[1].rotation.x = frontReach * 0.92;
          a.legs[2].rotation.x = hindKick;
          a.legs[3].rotation.x = hindKick * 0.94;
          a.bodyGroup.rotation.x = THREE.MathUtils.damp(
            a.bodyGroup.rotation.x,
            terrainSlopePitch + Math.cos(a.walkPhase) * 0.28,
            11,
            dt,
          );
          if (a.leftEar && a.rightEar) {
            const earBack = a.state === 'flee' ? -0.48 : -0.18;
            a.leftEar.rotation.x = earBack + Math.sin(elapsed * 6 + i) * 0.08;
            a.rightEar.rotation.x = earBack + Math.cos(elapsed * 5.7 + i) * 0.08;
          }
        } else {
          a.hopHeight = THREE.MathUtils.damp(a.hopHeight, 0, 10, dt);
          for (let l = 0; l < 4; l++) {
            a.legs[l].rotation.x = THREE.MathUtils.damp(a.legs[l].rotation.x, 0, 9, dt);
          }
          a.bodyGroup.rotation.x = THREE.MathUtils.damp(
            a.bodyGroup.rotation.x,
            terrainSlopePitch + desiredBodyRotX,
            7,
            dt,
          );
        }
      } else {
        const isRunning = a.state === 'flee' || a.speed > 3.6;
        const strideRate =
          a.species === 'elephant'
            ? 1.75
            : isRunning
              ? a.species === 'deer'
                ? 2.6
                : 2.9
              : a.species === 'lion' || a.species === 'tiger'
                ? 2.7
                : 3.2;

        if (a.speed > 0.16) {
          a.walkPhase += a.speed * dt * strideRate;
          const p = a.walkPhase;

          if (a.species === 'elephant') {
            // Heavy 4-beat amble: staggered phase, weighty body sway, zero leap
            const amp = Math.min(a.speed * 0.1, 0.32);
            const asym = (ph: number) => Math.sin(ph) + 0.18 * Math.sin(ph * 2);
            a.legs[0].rotation.x = asym(p) * amp;
            a.legs[1].rotation.x = asym(p + Math.PI) * amp;
            a.legs[2].rotation.x = asym(p + Math.PI * 1.35) * amp;
            a.legs[3].rotation.x = asym(p + Math.PI * 0.35) * amp;
            a.hopHeight = Math.abs(Math.sin(p * 2)) * 0.025;
            a.bodyGroup.rotation.z = THREE.MathUtils.damp(
              a.bodyGroup.rotation.z,
              desiredBodyRotZ + Math.sin(p) * 0.04,
              6,
              dt,
            );
            a.bodyGroup.rotation.x = THREE.MathUtils.damp(
              a.bodyGroup.rotation.x,
              terrainSlopePitch + desiredBodyRotX,
              6,
              dt,
            );
          } else if (isRunning) {
            // Realistic bounding gallop: paired front & hind legs with slight lead-lag + spine pitch
            const amp = THREE.MathUtils.clamp(a.speed * 0.11, 0.45, 0.85);
            const frontL = Math.sin(p) * amp + 0.15 * Math.sin(p * 2);
            const frontR = Math.sin(p - 0.32) * amp + 0.15 * Math.sin((p - 0.32) * 2);
            const hindL = Math.sin(p + Math.PI * 0.85) * amp;
            const hindR = Math.sin(p + Math.PI * 0.85 - 0.32) * amp;
            a.legs[0].rotation.x = frontL;
            a.legs[1].rotation.x = frontR;
            a.legs[2].rotation.x = hindL;
            a.legs[3].rotation.x = hindR;

            // Suspension phase & spine flexion
            const leap = a.species === 'deer' ? 0.46 : a.species === 'fox' ? 0.28 : 0.24;
            a.hopHeight = Math.max(0, Math.sin(p + 0.4)) * leap;
            a.bodyGroup.rotation.x = THREE.MathUtils.damp(
              a.bodyGroup.rotation.x,
              terrainSlopePitch + Math.cos(p) * 0.16,
              10,
              dt,
            );
            a.headGroup.rotation.x = THREE.MathUtils.damp(
              a.headGroup.rotation.x,
              desiredHeadRotX - Math.cos(p) * 0.1,
              10,
              dt,
            );
          } else {
            // Natural 4-beat quadruped walk (FL -> RR -> FR -> RL) + gentle head bob
            const amp = THREE.MathUtils.clamp(a.speed * 0.14, 0.18, 0.46);
            const asym = (ph: number) => Math.sin(ph) + 0.22 * Math.sin(ph * 2);
            a.legs[0].rotation.x = asym(p) * amp;
            a.legs[1].rotation.x = asym(p + Math.PI) * amp;
            a.legs[2].rotation.x = asym(p + Math.PI * 1.5) * amp;
            a.legs[3].rotation.x = asym(p + Math.PI * 0.5) * amp;

            a.hopHeight = Math.abs(Math.sin(p * 2)) * Math.min(a.speed * 0.012, 0.05);
            a.bodyGroup.rotation.x = THREE.MathUtils.damp(
              a.bodyGroup.rotation.x,
              terrainSlopePitch + desiredBodyRotX + Math.sin(p * 2) * 0.025,
              7,
              dt,
            );
            a.headGroup.rotation.x = THREE.MathUtils.damp(
              a.headGroup.rotation.x,
              desiredHeadRotX + Math.sin(p * 2 - 0.6) * 0.045,
              7,
              dt,
            );
          }
        } else {
          // Smoothly return legs to neutral standing pose when idle
          a.hopHeight = THREE.MathUtils.damp(a.hopHeight, 0, 8, dt);
          for (let l = 0; l < 4; l++) {
            a.legs[l].rotation.x = THREE.MathUtils.damp(a.legs[l].rotation.x, 0, 8, dt);
          }
          a.bodyGroup.rotation.x = THREE.MathUtils.damp(
            a.bodyGroup.rotation.x,
            terrainSlopePitch + desiredBodyRotX,
            6.5,
            dt,
          );
        }

        // Moving secondary animations (idle secondary animations already applied in 'idle' branch!)
        if (a.state !== 'idle') {
          if (a.species === 'elephant') {
            if (a.trunkGroup) {
              a.trunkGroup.rotation.x = THREE.MathUtils.damp(
                a.trunkGroup.rotation.x,
                Math.sin(elapsed * 2.1 + i) * 0.24 - (a.state === 'flee' ? 0.25 : 0),
                5,
                dt,
              );
              a.trunkGroup.rotation.z = THREE.MathUtils.damp(
                a.trunkGroup.rotation.z,
                Math.cos(elapsed * 1.4 + i) * 0.14,
                5,
                dt,
              );
            }
            if (a.leftEar && a.rightEar) {
              const flap = Math.sin(elapsed * (a.state === 'flee' ? 4.2 : 2.1) + i) * 0.26;
              a.leftEar.rotation.y = 0.44 + flap;
              a.rightEar.rotation.y = -0.44 - flap;
            }
          }
          if (a.tailGroup) {
            if (a.species === 'deer') {
              a.tailGroup.rotation.x = a.state === 'flee' || a.state === 'alert' ? 1.22 : 0.12;
            } else {
              a.tailGroup.rotation.y = Math.sin(elapsed * (a.state === 'flee' ? 5.2 : 3.1) + i) * 0.36;
            }
          }
        }
      }

      const waterDepth = Math.max(0, RIVER_WATER_LEVEL - groundY);
      const wadingSink = waterDepth > 0.04 ? Math.min(0.28, waterDepth * 0.45) : 0;
      a.root.position.set(a.x, groundY - wadingSink + a.hopHeight, a.z);
      a.root.rotation.y = a.heading;
      if (!a.isGlb) {
        // Subtle natural breathing motion
        a.bodyGroup.scale.y = 1 + Math.sin(elapsed * 2.2 + i) * 0.015;
      }

      if (powerActive) {
        if (a.godzillaPower) {
          a.godzillaPower.updateVisuals(dt, elapsed, a.x, a.z, groundY, a.heading, a.root);
        } else if (a.kuramaPower) {
          a.kuramaPower.updateVisuals(dt, elapsed, a.x, a.z, groundY, a.heading, a.root);
        }
      }
    }

    // 2. Update realistic soaring, swooping & reactive birds with two-joint wings
    const birdAltMult = isRain ? 0.82 : isNight ? 0.88 : 1.0;
    const baseFlapMult = isRain ? 1.28 : thunderFlash > 0.25 ? 1.75 : 1.0;
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      const prevAng = b.angle;
      const spdScale = (isRain ? 1.15 : isNight ? 0.78 : 1.0) * (thunderFlash > 0.35 ? 1.35 : 1.0);
      b.angle += b.angularSpeed * spdScale * dt;

      // Thermal figure-8 / wandering radius modulation + vertical swoop
      const thermalR = b.orbitRadius + Math.sin(elapsed * 0.32 + b.flapPhase) * 6.5;
      const bx = b.centerX + Math.cos(b.angle) * thermalR;
      const bz = b.centerZ + Math.sin(b.angle) * thermalR;
      const prevBy = b.altitude * birdAltMult + Math.sin((elapsed - dt) * 0.68 + i) * 2.4;
      const by = b.altitude * birdAltMult + Math.sin(elapsed * 0.68 + i) * 2.4;
      const climbRate = (by - prevBy) / Math.max(dt, 0.001);

      // Startle climb if Iron Man flies close or horn honks nearby
      const distBirdPlayer = Math.hypot(bx - playerX, bz - playerZ);
      const birdStartled =
        (distBirdPlayer < 26 && (hornPulseActive || thunderFlash > 0.3)) ||
        distBirdPlayer < 14;

      b.root.position.set(bx, by + (birdStartled ? 2.5 : 0), bz);

      const tx = -Math.sin(b.angle) * Math.sign(b.angularSpeed);
      const tz = Math.cos(b.angle) * Math.sign(b.angularSpeed);
      const turnRate = (b.angle - prevAng) / Math.max(dt, 0.001);
      const bank = THREE.MathUtils.clamp(turnRate * 1.4, -0.45, 0.45);
      const pitch = THREE.MathUtils.clamp(climbRate * 0.08 + (birdStartled ? 0.25 : 0), -0.32, 0.35);
      b.root.rotation.set(pitch, Math.atan2(-tx, -tz), bank);

      // Flap actively when climbing or startled; glide smoothly when descending
      const glideCycle = Math.sin(elapsed * 0.55 + b.flapPhase);
      const climbing = climbRate > 0.15 || birdStartled;
      const flapStrength = climbing ? 1.05 : glideCycle > b.glideBias && !isRain ? 0.08 : 0.85;
      const flapRateNow = b.flapRate * baseFlapMult * (birdStartled ? 1.45 : 1.0);
      const beat = Math.sin(elapsed * flapRateNow + b.flapPhase) * 0.54 * flapStrength;
      const wristLag =
        Math.sin(elapsed * flapRateNow + b.flapPhase - 0.7) * 0.44 * flapStrength;

      b.leftInnerWing.rotation.z = -beat + (flapStrength < 0.2 ? 0.08 : 0);
      b.leftOuterWing.rotation.z = -wristLag;
      b.rightInnerWing.rotation.z = beat - (flapStrength < 0.2 ? 0.08 : 0);
      b.rightOuterWing.rotation.z = wristLag;
      b.tailFan.rotation.x = Math.sin(elapsed * 1.5 + i) * 0.08 - pitch * 0.5;
    }
  };

  return {
    root,
    update,
    dispose: () => {
      disposed = true;
      for (const m of glbMixers) m.stopAllAction();
      for (const item of disposables) item.dispose();
    },
  };
}
