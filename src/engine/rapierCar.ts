import * as THREE from 'three';
import type RAPIER_NS from '@dimforge/rapier3d';
import {
  completeAssetTask,
  createConfiguredGltfLoader,
  loadGltfWithRetry,
  registerAssetTask,
} from './assetQueue';
import {
  bridgeLocalToWorld,
  FOREST_BRIDGES,
  groundInfoAt,
  terrainHeightAt,
  WORLD_PLAY_RADIUS,
} from './terrain';
import type {
  CarPhysicsState,
  StaticBoxCollider,
  StaticCylinderCollider,
  VehicleInputState,
} from './physics';

interface WheelVisual {
  container: THREE.Object3D;
  suspension: THREE.Object3D | null;
  cylinder: THREE.Object3D | null;
}

const WHEEL_OFFSET = { x: 0.9, y: 0, z: 0.75 };
const WHEEL_RADIUS = 0.4;
const SUSPENSION_HEIGHTS = { low: 0.88, mid: 1.23, high: 1.63 };
const SUSPENSION_STIFFNESS = { low: 20, mid: 30, high: 40 };

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

const _worldUp = new THREE.Vector3(0, 1, 0);
const _worldDown = new THREE.Vector3(0, -1, 0);
const _flipTorque = new THREE.Vector3();

function remapClamp(
  value: number,
  inMin: number,
  inMax: number,
  outMin: number,
  outMax: number,
): number {
  const t = Math.max(0, Math.min(1, (value - inMin) / (inMax - inMin)));
  return outMin + t * (outMax - outMin);
}

/**
 * Exact Rapier3D PhysicsVehicle + GLB VisualVehicle & Bridge from bruno-simon-folio-2025,
 * adapted to sync with velodrive-studio's terrain, colliders, headlights, water physics, and camera.
 */
export class RapierPortfolioCar {
  public ready = false;
  public root = new THREE.Group();

  private RAPIER!: typeof RAPIER_NS;
  private world!: RAPIER_NS.World;
  private chassisBody!: RAPIER_NS.RigidBody;
  private controller!: RAPIER_NS.DynamicRayCastVehicleController;
  private chassisMass = 2.5;

  // Physics constants (exact PhysicsVehicle.js values, slightly brisker normal topSpeed for open valley)
  private steeringAmplitude = 0.5;
  private engineForceAmplitude = 300;
  private boostMultiplier = 2;
  private topSpeed = 9;
  private topSpeedBoost = 40;
  private brakeAmplitude = 35;
  private idleBrake = 0.06;
  private reverseBrake = 0.4;
  private frictionSlip = 0.9;

  // Derived physics state
  private position = new THREE.Vector3();
  private prevPosition = new THREE.Vector3();
  private quaternion = new THREE.Quaternion();
  private velocity = new THREE.Vector3();
  private direction = new THREE.Vector3(1, 0, 0);
  private forward = new THREE.Vector3(1, 0, 0);
  private upward = new THREE.Vector3(0, 1, 0);
  private sideward = new THREE.Vector3(0, 0, 1);
  private speed = 0;
  private forwardSpeed = 0;
  private goingForward = true;
  private wheelBasePositions: THREE.Vector3[] = [];
  private wheelInContact = [false, false, false, false];
  private wheelSuspensionLength = [0.88, 0.88, 0.88, 0.88];
  private smoothedSteering = 0;
  private currentWheelSpin = 0;

  // Recovery timers
  private upsideDownTimer = 0;
  private flipCooldown = 0;
  private smoothedSteer = 0;

  // Visual parts from default.glb
  private chassisObj: THREE.Object3D | null = null;
  private blinkerLeft: THREE.Object3D | null = null;
  private blinkerRight: THREE.Object3D | null = null;
  private stopLights: THREE.Object3D | null = null;
  private backLights: THREE.Mesh | null = null;
  private headlightsMesh: THREE.Mesh | null = null;
  private cell1: THREE.Object3D | null = null;
  private cell2: THREE.Object3D | null = null;
  private cell3: THREE.Object3D | null = null;
  private energyObj: THREE.Object3D | null = null;
  private antennaObj: THREE.Object3D | null = null;
  private wheels: WheelVisual[] = [];

  // Original car light materials (matching Materials.js & VisualVehicle.js)
  private headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff5dc,
    emissive: 0xfff5dc,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  private stopLightMat = new THREE.MeshStandardMaterial({
    color: 0xff3e00,
    emissive: 0xff3e00,
    emissiveIntensity: 2.6,
    roughness: 0.2,
  });
  private backLightBrakeMat = new THREE.MeshStandardMaterial({
    color: 0xff8641,
    emissive: 0xff3e00,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  private backLightReverseMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  private blinkerMat = new THREE.MeshStandardMaterial({
    color: 0xff8641,
    emissive: 0xff5500,
    emissiveIntensity: 2.5,
    roughness: 0.2,
  });
  private energyMat = new THREE.MeshStandardMaterial({
    color: 0x7940ff,
    emissive: 0x7940ff,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });

  // Headlights attached to chassis
  private leftSpot: THREE.SpotLight | null = null;
  private rightSpot: THREE.SpotLight | null = null;
  private isSoftwareGl: boolean;
  private blinkTimer = 0;
  private blinkOn = false;
  private boostAnimMix = 0;

  constructor(isSoftwareGl: boolean) {
    this.isSoftwareGl = isSoftwareGl;
  }

  public async init(
    startX: number,
    startZ: number,
    startHeading: number,
    boxColliders: StaticBoxCollider[],
    cylinderColliders: StaticCylinderCollider[],
  ): Promise<void> {
    registerAssetTask('rapier-physics', 'Loading 3D physics engine...');
    registerAssetTask('vehicle-model', 'Loading 4x4 vehicle...');
    registerAssetTask('scenery-model', 'Loading bridges & scenery...');

    const loader = createConfiguredGltfLoader();
    const [RAPIER, carGltf, sceneryGltf] = await Promise.all([
      import('@dimforge/rapier3d').finally(() => completeAssetTask('rapier-physics', 'Physics ready')),
      loadGltfWithRetry(loader, '/vehicle/default.glb').finally(() =>
        completeAssetTask('vehicle-model', 'Vehicle ready'),
      ),
      loadGltfWithRetry(loader, '/scenery/scenery.glb').finally(() =>
        completeAssetTask('scenery-model', 'Scenery ready'),
      ),
    ]);

    this.RAPIER = RAPIER;
    this.world = new RAPIER.World({ x: 0.0, y: -9.81, z: 0.0 });

    // 1. Build smooth Rapier Heightfield from velodrive-studio terrainHeightAt
    const segments = 240;
    const size = WORLD_PLAY_RADIUS * 2 + 24;
    const heights = new Float32Array((segments + 1) * (segments + 1));
    for (let col = 0; col <= segments; col++) {
      const x = -size / 2 + (col / segments) * size;
      for (let row = 0; row <= segments; row++) {
        const z = -size / 2 + (row / segments) * size;
        heights[col * (segments + 1) + row] = terrainHeightAt(x, z);
      }
    }
    const hfBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.world.createCollider(
      RAPIER.ColliderDesc.heightfield(segments, segments, heights, {
        x: size,
        y: 1.0,
        z: size,
      }).setFriction(0.95),
      hfBody,
    );

    // 2. Add static box & cylinder colliders into Rapier world
    for (const box of boxColliders) {
      const hx = (box.maxX - box.minX) * 0.5;
      const hz = (box.maxZ - box.minZ) * 0.5;
      const hy = Math.max(0.5, box.height * 0.5);
      const cx = (box.minX + box.maxX) * 0.5;
      const cz = (box.minZ + box.maxZ) * 0.5;
      const gy = terrainHeightAt(cx, cz);
      const rb = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(cx, gy + hy, cz),
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.5),
        rb,
      );
    }

    for (const cyl of cylinderColliders) {
      const hy = Math.max(0.5, cyl.height * 0.5);
      const gy = terrainHeightAt(cyl.x, cyl.z);
      const rb = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(cyl.x, gy + hy, cyl.z),
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.cylinder(hy, cyl.radius).setFriction(0.5),
        rb,
      );
    }

    // 3. Add Bridges from car portfolio's scenery.glb with exact Rapier Trimesh physics
    this.setupPortfolioBridges(sceneryGltf.scene);

    // 4. Create exact Chassis RigidBody + Colliders from PhysicsVehicle.js
    const startY = terrainHeightAt(startX, startZ) + 1.8;
    const yaw = startHeading + Math.PI * 0.5;
    const startQuat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      yaw,
    );

    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(startX, startY, startZ)
      .setRotation({ x: startQuat.x, y: startQuat.y, z: startQuat.z, w: startQuat.w })
      .setCanSleep(false);

    this.chassisBody = this.world.createRigidBody(rbDesc);

    // Main collider (exact Physics.js setMassProperties + PhysicsVehicle.js centerOfMass)
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(1.3, 0.4, 0.85)
        .setTranslation(0, -0.1, 0)
        .setMassProperties(
          2.5,
          { x: 0, y: -0.5, z: 0 },
          { x: 1, y: 1, z: 1 },
          { x: 0, y: 0, z: 0, w: 1 },
        )
        .setFriction(0.4),
      this.chassisBody,
    );
    // Top cabin collider
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.5, 0.15, 0.65)
        .setTranslation(0, 0.4, 0)
        .setMass(0)
        .setFriction(0.4),
      this.chassisBody,
    );
    // Bumper collider (raised slightly so it never snags on terrain ridges or bridge ramps)
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(1.45, 0.34, 0.85)
        .setTranslation(0.1, 0.02, 0)
        .setMass(0)
        .setFriction(0.35),
      this.chassisBody,
    );

    this.chassisMass = this.chassisBody.mass();
    this.position.set(startX, startY, startZ);
    this.prevPosition.copy(this.position);
    this.quaternion.copy(startQuat);

    // 5. Create Rapier VehicleController with exact wheel settings
    this.controller = this.world.createVehicleController(this.chassisBody);
    const wheelPositions = [
      new THREE.Vector3(WHEEL_OFFSET.x, WHEEL_OFFSET.y, WHEEL_OFFSET.z),
      new THREE.Vector3(WHEEL_OFFSET.x, WHEEL_OFFSET.y, -WHEEL_OFFSET.z),
      new THREE.Vector3(-WHEEL_OFFSET.x, WHEEL_OFFSET.y, WHEEL_OFFSET.z),
      new THREE.Vector3(-WHEEL_OFFSET.x, WHEEL_OFFSET.y, -WHEEL_OFFSET.z),
    ];

    for (let i = 0; i < 4; i++) {
      this.wheelBasePositions.push(wheelPositions[i]);
      this.controller.addWheel(
        wheelPositions[i],
        { x: 0, y: -1, z: 0 },
        { x: 0, y: 0, z: 1 },
        SUSPENSION_HEIGHTS.low,
        WHEEL_RADIUS,
      );
      this.controller.setWheelFrictionSlip(i, this.frictionSlip);
      this.controller.setWheelMaxSuspensionForce(i, 150);
      this.controller.setWheelMaxSuspensionTravel(i, 2);
      this.controller.setWheelSideFrictionStiffness(i, 3);
      this.controller.setWheelSuspensionCompression(i, 10);
      this.controller.setWheelSuspensionRelaxation(i, 2.7);
      this.controller.setWheelSuspensionStiffness(i, SUSPENSION_STIFFNESS.low);
    }

    // 6. Setup VisualVehicle from default.glb
    this.setupVisualModel(carGltf.scene);
    this.ready = true;
  }

  private setupPortfolioBridges(sceneryScene: THREE.Object3D): void {
    const bridgeTemplate = sceneryScene.getObjectByName('bridgePhysicalFixed');
    if (!bridgeTemplate || !(bridgeTemplate as THREE.Mesh).isMesh) return;

    const srcMesh = bridgeTemplate as THREE.Mesh;
    const baseGeo = srcMesh.geometry.clone();
    baseGeo.computeBoundingBox();
    const bb = baseGeo.boundingBox!;
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    bb.getCenter(center);
    bb.getSize(size);

    // Center the geometry and rotate +90deg around Y so bridge span (Z) aligns with +X
    baseGeo.translate(-center.x, -bb.min.y, -center.z);
    baseGeo.rotateY(Math.PI * 0.5);
    baseGeo.computeBoundingBox();
    const rotSize = new THREE.Vector3();
    baseGeo.boundingBox!.getSize(rotSize);

    const bridgeMat = new THREE.MeshStandardMaterial({
      color: 0x8b6745,
      roughness: 0.78,
      metalness: 0.06,
    });

    const raycaster = new THREE.Raycaster();
    const downDir = new THREE.Vector3(0, -1, 0);

    for (const b of FOREST_BRIDGES) {
      const scaleX = b.length / Math.max(1, rotSize.x);
      const scaleZ = b.width / Math.max(1, rotSize.z);
      const scaleY = 1.0;

      const geo = baseGeo.clone();
      geo.scale(scaleX, scaleY, scaleZ);

      // Measure actual road deck height at the bridge ends in local mesh space
      const tempMesh = new THREE.Mesh(geo, bridgeMat);
      tempMesh.updateMatrixWorld(true);
      const sampleDeckLocalY = (lx: number): number | null => {
        raycaster.set(new THREE.Vector3(lx, 15, 0), downDir);
        const hits = raycaster.intersectObject(tempMesh, false);
        return hits.length > 0 ? hits[0].point.y : null;
      };

      const endLeftY = sampleDeckLocalY(-b.length * 0.42) ?? 1.7;
      const endRightY = sampleDeckLocalY(b.length * 0.42) ?? 1.7;
      const localEndAvgY = (endLeftY + endRightY) * 0.5;
      const worldApproachY = (b.startGroundY + b.endGroundY) * 0.5;

      // Align the visual bridge's deck ends flush with the terrain approach slopes
      const bridgeY = worldApproachY - localEndAvgY + 0.04;
      const mesh = new THREE.Mesh(geo, bridgeMat);
      mesh.position.set(b.x, bridgeY, b.z);
      mesh.rotation.y = b.rotationY;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.root.add(mesh);

      // Sample the exact visual surface along the bridge to build 1:1 Rapier deck colliders
      const segs = 24;
      const segLen = b.length / segs;
      const sampledYs: number[] = [];
      for (let s = 0; s <= segs; s++) {
        const lx = -b.length * 0.5 + s * segLen;
        const clampedLx = THREE.MathUtils.clamp(lx, -b.length * 0.47, b.length * 0.47);
        const localY = sampleDeckLocalY(clampedLx) ?? localEndAvgY;
        sampledYs.push(bridgeY + localY);
      }

      for (let s = 0; s < segs; s++) {
        const lx = -b.length * 0.5 + (s + 0.5) * segLen;
        const y0 = sampledYs[s];
        const y1 = sampledYs[s + 1];
        const deckY = (y0 + y1) * 0.5;
        const slopeZ = Math.atan2(y1 - y0, segLen);
        const worldPos = bridgeLocalToWorld(b, lx, 0);

        const qYaw = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 1, 0),
          b.rotationY,
        );
        const qSlope = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 0, 1),
          slopeZ,
        );
        const qFinal = qYaw.multiply(qSlope);

        const deckRb = this.world.createRigidBody(
          this.RAPIER.RigidBodyDesc.fixed()
            .setTranslation(worldPos.x, deckY - 0.25, worldPos.z)
            .setRotation({ x: qFinal.x, y: qFinal.y, z: qFinal.z, w: qFinal.w }),
        );
        this.world.createCollider(
          this.RAPIER.ColliderDesc.cuboid(
            segLen * 0.5,
            0.25,
            b.width * 0.46,
          ).setFriction(0.95),
          deckRb,
        );
      }

      // Approach ramp colliders at both ends so wheels transition seamlessly from terrain to bridge
      for (const end of [-1, 1]) {
        const endLx = end * (b.length * 0.5 + 1.2);
        const endWorld = bridgeLocalToWorld(b, endLx, 0);
        const groundY = terrainHeightAt(endWorld.x, endWorld.z);
        const edgeDeckY = end < 0 ? sampledYs[0] : sampledYs[segs];
        const rampMidY = (groundY + edgeDeckY) * 0.5;
        const rampSlopeZ = Math.atan2(
          end < 0 ? edgeDeckY - groundY : groundY - edgeDeckY,
          2.6,
        );

        const qYaw = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 1, 0),
          b.rotationY,
        );
        const qSlope = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 0, 1),
          rampSlopeZ,
        );
        const qRamp = qYaw.multiply(qSlope);

        const rampRb = this.world.createRigidBody(
          this.RAPIER.RigidBodyDesc.fixed()
            .setTranslation(endWorld.x, rampMidY - 0.25, endWorld.z)
            .setRotation({ x: qRamp.x, y: qRamp.y, z: qRamp.z, w: qRamp.w }),
        );
        this.world.createCollider(
          this.RAPIER.ColliderDesc.cuboid(1.4, 0.25, b.width * 0.48).setFriction(0.95),
          rampRb,
        );
      }

      // Side guardrails along bridge edges
      for (const side of [-1, 1]) {
        const railPos = bridgeLocalToWorld(b, 0, side * (b.width * 0.46));
        const midY = sampledYs[Math.floor(segs * 0.5)] + 0.55;
        const qRail = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 1, 0),
          b.rotationY,
        );
        const railRb = this.world.createRigidBody(
          this.RAPIER.RigidBodyDesc.fixed()
            .setTranslation(railPos.x, midY, railPos.z)
            .setRotation({ x: qRail.x, y: qRail.y, z: qRail.z, w: qRail.w }),
        );
        this.world.createCollider(
          this.RAPIER.ColliderDesc.cuboid(b.length * 0.48, 0.55, 0.16).setFriction(0.3),
          railRb,
        );
      }
    }
  }

  private setupVisualModel(scene: THREE.Object3D): void {
    const parts: Record<string, THREE.Object3D> = {};
    const searchList = [
      'bodyPainted',
      'chassis',
      'blinkerLeft',
      'blinkerRight',
      'stopLights',
      'backLights',
      'headlights',
      'wheelContainer',
      'antenna',
      'cell1',
      'cell2',
      'cell3',
      'energy',
    ].map((name) => new RegExp(`^(${name})`, 'i'));

    scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        if (/^cellsEnergy/i.test(child.name)) {
          (child as THREE.Mesh).material = this.energyMat;
        }
      }
      for (const re of searchList) {
        const match = child.name.match(re);
        if (match) {
          parts[match[0]] = child;
        }
      }
    });

    this.chassisObj = parts.chassis || scene;
    this.chassisObj.rotation.reorder('YXZ');
    this.root.add(this.chassisObj);

    this.blinkerLeft = parts.blinkerLeft || null;
    this.blinkerRight = parts.blinkerRight || null;
    this.stopLights = parts.stopLights || null;
    this.backLights = (parts.backLights as THREE.Mesh) || null;
    this.headlightsMesh = (parts.headlights as THREE.Mesh) || null;
    this.cell1 = parts.cell1 || null;
    this.cell2 = parts.cell2 || null;
    this.cell3 = parts.cell3 || null;
    this.energyObj = parts.energy || null;
    this.antennaObj = parts.antenna || null;

    if (this.headlightsMesh) {
      this.headlightsMesh.material = this.headlightMat;
    }
    if (this.stopLights && (this.stopLights as THREE.Mesh).isMesh) {
      (this.stopLights as THREE.Mesh).material = this.stopLightMat;
    }
    if (this.blinkerLeft && (this.blinkerLeft as THREE.Mesh).isMesh) {
      (this.blinkerLeft as THREE.Mesh).material = this.blinkerMat;
    }
    if (this.blinkerRight && (this.blinkerRight as THREE.Mesh).isMesh) {
      (this.blinkerRight as THREE.Mesh).material = this.blinkerMat;
    }

    if (this.blinkerLeft) this.blinkerLeft.visible = false;
    if (this.blinkerRight) this.blinkerRight.visible = false;
    if (this.stopLights) this.stopLights.visible = false;
    if (this.backLights) this.backLights.visible = false;

    // Clone 4 wheels from wheelContainer (exact VisualVehicle.js logic)
    if (parts.wheelContainer) {
      parts.wheelContainer.visible = false;
      for (let i = 0; i < 4; i++) {
        const container = parts.wheelContainer.clone(true);
        container.visible = true;
        this.chassisObj.add(container);

        let suspension: THREE.Object3D | null = null;
        let cylinder: THREE.Object3D | null = null;
        container.traverse((c) => {
          if (/^wheelSuspension/i.test(c.name)) suspension = c;
          if (/^wheelCylinder/i.test(c.name)) cylinder = c;
        });

        if (cylinder) {
          (cylinder as THREE.Object3D).position.set(0, 0, 0);
        }
        if (i === 0 || i === 2) {
          container.rotation.y = Math.PI;
        }

        this.wheels.push({ container, suspension, cylinder });
      }
    }

    // Add headlights oriented along car's +X forward axis
    if (!this.isSoftwareGl) {
      const makeSpot = (zOffset: number) => {
        const spot = new THREE.SpotLight(0xfff0cc, 0, 48, 0.55, 0.5, 1.4);
        spot.position.set(1.35, 0.15, zOffset);
        const target = new THREE.Object3D();
        target.position.set(14, -0.8, zOffset * 0.7);
        this.chassisObj!.add(target);
        spot.target = target;
        this.chassisObj!.add(spot);
        return spot;
      };
      this.leftSpot = makeSpot(-0.55);
      this.rightSpot = makeSpot(0.55);
    }
  }

  /**
   * Exact flip recovery from PhysicsVehicle.js (lines 404-438).
   */
  private flipJump(): void {
    const sidewardDot = _worldUp.dot(this.sideward);
    const forwardDot = _worldUp.dot(this.forward);
    const upwardDot = _worldUp.dot(this.upward);

    const sidewardAbs = Math.abs(sidewardDot);
    const forwardAbs = Math.abs(forwardDot);
    const upwardAbs = Math.abs(upwardDot);

    this.chassisBody.applyImpulse(
      { x: 0, y: 5 * this.chassisMass, z: 0 },
      true,
    );

    if (upwardAbs > sidewardAbs && upwardAbs > forwardAbs) {
      _flipTorque.set(0.8 * this.chassisMass, 0, 0);
    } else {
      _flipTorque.set(
        sidewardDot * 0.4 * this.chassisMass,
        0,
        -forwardDot * 0.8 * this.chassisMass,
      );
    }
    _flipTorque.applyQuaternion(this.quaternion);
    this.chassisBody.applyTorqueImpulse(
      { x: _flipTorque.x, y: _flipTorque.y, z: _flipTorque.z },
      true,
    );
  }

  public resetAt(x: number, z: number, heading: number): void {
    if (!this.ready) return;
    const y = terrainHeightAt(x, z) + 1.8;
    const yaw = heading + Math.PI * 0.5;
    const quat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      yaw,
    );
    this.chassisBody.setTranslation({ x, y, z }, true);
    this.chassisBody.setRotation(
      { x: quat.x, y: quat.y, z: quat.z, w: quat.w },
      true,
    );
    this.chassisBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassisBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.position.set(x, y, z);
    this.prevPosition.copy(this.position);
    this.upsideDownTimer = 0;
  }

  public setLightsState(nightFactor: number, headlightsOn: boolean): void {
    if (!this.ready) return;
    const power = headlightsOn ? (0.55 + nightFactor * 0.45) * 65 : 0;
    if (this.leftSpot) this.leftSpot.intensity = power;
    if (this.rightSpot) this.rightSpot.intensity = power;
    this.headlightMat.emissiveIntensity = headlightsOn
      ? 2.2 + nightFactor * 2.2
      : 0.25;
  }

  public step(
    dt: number,
    input: VehicleInputState,
    active: boolean,
    carStateOut: CarPhysicsState,
  ): void {
    if (!this.ready || dt <= 0) return;

    const accelerating = active
      ? (input.forward ? 1 : 0) - (input.backward ? 1 : 0) || input.analogThrottle
      : 0;
    const rawSteering = active
      ? (input.left ? 1 : 0) - (input.right ? 1 : 0) || -input.analogSteer
      : 0;
    const boosting = active && input.boost ? 1 : 0;
    const braking = active && input.handbrake ? 1 : 0;
    const jumping = active && input.ascend;

    // 1. Pre-physics (exact PhysicsVehicle.js updatePrePhysics)
    const targetTopSpeed = lerp(this.topSpeed, this.topSpeedBoost, boosting);
    const overflowSpeed = Math.max(0, this.speed - targetTopSpeed);
    let engineForce =
      ((accelerating * (1 + boosting * this.boostMultiplier)) *
        this.engineForceAmplitude) /
      (1 + overflowSpeed) *
      dt;

    let brake = braking;
    if (!braking && Math.abs(accelerating) < 0.1) {
      brake = this.idleBrake;
    }
    if (
      this.speed > 0.5 &&
      ((accelerating > 0 && !this.goingForward) ||
        (accelerating < 0 && this.goingForward))
    ) {
      brake = this.reverseBrake;
      engineForce = 0;
    }
    brake *= this.brakeAmplitude * dt;

    const steerSpeedFactor = 1 / (1 + this.speed * 0.025);
    this.smoothedSteer = THREE.MathUtils.damp(
      this.smoothedSteer,
      rawSteering * steerSpeedFactor,
      11,
      dt,
    );
    const steer = this.smoothedSteer * this.steeringAmplitude;
    this.controller.setWheelSteering(0, steer);
    this.controller.setWheelSteering(1, steer);

    const suspHeight = jumping
      ? SUSPENSION_HEIGHTS.high
      : SUSPENSION_HEIGHTS.low;
    const suspStiff = jumping
      ? SUSPENSION_STIFFNESS.high
      : SUSPENSION_STIFFNESS.low;

    for (let i = 0; i < 4; i++) {
      this.controller.setWheelBrake(i, brake);
      this.controller.setWheelEngineForce(i, engineForce);
      this.controller.setWheelSuspensionRestLength(i, suspHeight);
      this.controller.setWheelSuspensionStiffness(i, suspStiff);
    }

    // Mild water drag only (no upward impulse, matching waterGravityMultiplier: 0 in PhysicsVehicle.js)
    const gPre = groundInfoAt(this.position.x, this.position.z);
    if (gPre.waterDepth > 0.05) {
      const depth = Math.min(gPre.waterDepth, 1.2);
      const lin = this.chassisBody.linvel();
      const linDamp = Math.max(0.98, 1 - depth * 0.12 * dt);
      this.chassisBody.setLinvel(
        { x: lin.x * linDamp, y: lin.y, z: lin.z * linDamp },
        true,
      );
    }

    const simDt = Math.min(1 / 60, dt);
    this.controller.updateVehicle(simDt);
    this.world.timestep = simDt;
    this.world.step();

    // 2. Post-physics (exact PhysicsVehicle.js updatePostPhysics)
    this.prevPosition.copy(this.position);
    const t = this.chassisBody.translation();
    const r = this.chassisBody.rotation();
    this.position.set(t.x, t.y, t.z);
    this.quaternion.set(r.x, r.y, r.z, r.w);

    this.velocity.copy(this.position).sub(this.prevPosition);
    if (this.velocity.lengthSq() > 1e-8) {
      this.direction.copy(this.velocity).normalize();
    }
    this.sideward.set(0, 0, 1).applyQuaternion(this.quaternion);
    this.upward.set(0, 1, 0).applyQuaternion(this.quaternion);
    this.forward.set(1, 0, 0).applyQuaternion(this.quaternion);

    this.speed = this.velocity.length() / dt;
    const forwardRatio = this.direction.dot(this.forward);
    this.goingForward = forwardRatio > 0.5;
    this.forwardSpeed = this.speed * forwardRatio;

    // Upside-down recovery (exact 3s delay from Player.js, or immediate on Spacebar)
    if (this.flipCooldown > 0) this.flipCooldown -= dt;
    const upsideDownRatio = this.upward.dot(_worldDown) * 0.5 + 0.5;
    if (upsideDownRatio > 0.3) {
      this.upsideDownTimer += dt;
      if (
        this.flipCooldown <= 0 &&
        (jumping || this.upsideDownTimer > 3.0)
      ) {
        this.flipJump();
        this.flipCooldown = 1.0;
        this.upsideDownTimer = 0;
      }
    } else {
      this.upsideDownTimer = 0;
    }

    const g = groundInfoAt(this.position.x, this.position.z);

    let inContactCount = 0;
    for (let i = 0; i < 4; i++) {
      const inContact = this.controller.wheelIsInContact(i);
      this.wheelInContact[i] = inContact;
      this.wheelSuspensionLength[i] =
        this.controller.wheelSuspensionLength(i) ?? SUSPENSION_HEIGHTS.low;
      if (inContact) inContactCount++;
    }

    // 3. Update VisualVehicle meshes
    if (this.chassisObj) {
      this.chassisObj.position.copy(this.position);
      this.chassisObj.quaternion.copy(this.quaternion);
    }

    this.smoothedSteering +=
      (rawSteering * this.steeringAmplitude - this.smoothedSteering) * dt * 16;
    const wheelsRotation = (this.forwardSpeed / WHEEL_RADIUS) * 0.006;
    this.currentWheelSpin += wheelsRotation;

    for (let i = 0; i < this.wheels.length; i++) {
      const visualWheel = this.wheels[i];
      const basePos = this.wheelBasePositions[i];

      if (!braking || accelerating !== 0) {
        if (visualWheel.cylinder) {
          if (i === 0 || i === 2) visualWheel.cylinder.rotation.z += wheelsRotation;
          else visualWheel.cylinder.rotation.z -= wheelsRotation;
        }
      }

      if (i === 0) visualWheel.container.rotation.y = Math.PI + this.smoothedSteering;
      if (i === 1) visualWheel.container.rotation.y = this.smoothedSteering;

      let wheelY = basePos.y - this.wheelSuspensionLength[i];
      wheelY = Math.min(wheelY, -0.5);
      visualWheel.container.position.x = basePos.x;
      visualWheel.container.position.y +=
        (wheelY - visualWheel.container.position.y) * Math.min(1, 25 * dt);
      visualWheel.container.position.z = basePos.z;

      if (visualWheel.suspension) {
        visualWheel.suspension.scale.y = Math.max(
          0.1,
          Math.abs(visualWheel.container.position.y) - 0.5,
        );
      }
    }

    // Lights & blinkers (exact VisualVehicle.js logic & colors)
    const isBrakingVisual =
      braking > 0 ||
      (this.speed > 0.5 &&
        ((accelerating > 0 && !this.goingForward) ||
          (accelerating < 0 && this.goingForward)));

    if (this.stopLights) this.stopLights.visible = isBrakingVisual;
    if (this.backLights) {
      if (isBrakingVisual) {
        this.backLights.visible = true;
        this.backLights.material = this.backLightBrakeMat;
      } else if (accelerating < 0) {
        this.backLights.visible = true;
        this.backLights.material = this.backLightReverseMat;
      } else {
        this.backLights.visible = false;
      }
    }

    if (rawSteering !== 0) {
      this.blinkTimer += dt;
      if (this.blinkTimer >= 0.4) {
        this.blinkTimer = 0;
        this.blinkOn = !this.blinkOn;
      }
      if (this.blinkerLeft) this.blinkerLeft.visible = rawSteering > 0 && this.blinkOn;
      if (this.blinkerRight) this.blinkerRight.visible = rawSteering < 0 && this.blinkOn;
    } else {
      this.blinkTimer = 0;
      this.blinkOn = false;
      if (this.blinkerLeft) this.blinkerLeft.visible = false;
      if (this.blinkerRight) this.blinkerRight.visible = false;
    }

    // Boost energy cells
    this.boostAnimMix = Math.max(
      0,
      Math.min(1, this.boostAnimMix + (boosting ? 1 : -1) * dt * 2),
    );
    this.energyMat.emissiveIntensity = boosting ? 3.0 : 1.4;
    if (this.energyObj && this.cell1 && this.cell2 && this.cell3) {
      this.cell1.position.y = remapClamp(this.boostAnimMix, 0, 0.6, 0.2, 0);
      this.cell3.position.y = remapClamp(this.boostAnimMix, 0.2, 0.8, 0.2, 0);
      this.cell2.position.y = remapClamp(this.boostAnimMix, 0.4, 1, 0.2, 0);
    }

    // Gentle antenna wobble
    if (this.antennaObj) {
      this.antennaObj.rotation.z = Math.sin(performance.now() * 0.006) * 0.08;
    }

    // 4. Sync back to velodrive-studio CarPhysicsState
    carStateOut.x = this.position.x;
    carStateOut.y = this.position.y;
    carStateOut.z = this.position.z;
    carStateOut.vx = this.velocity.x / dt;
    carStateOut.vy = this.velocity.y / dt;
    carStateOut.vz = this.velocity.z / dt;
    carStateOut.heading = Math.atan2(-this.forward.x, -this.forward.z);
    carStateOut.speed = this.speed;
    carStateOut.steerAngle = this.smoothedSteering;
    carStateOut.wheelSpin = this.currentWheelSpin;
    carStateOut.isBoosting = boosting > 0 && accelerating > 0;
    carStateOut.isBraking = isBrakingVisual;
    carStateOut.isReversing = accelerating < 0 && !this.goingForward;
    carStateOut.isAirborne = inContactCount === 0;
    carStateOut.waterDepth = g.waterDepth;
    carStateOut.surface = g.surface;
    carStateOut.boostEnergy = boosting
      ? Math.max(0, carStateOut.boostEnergy - dt * 0.25)
      : Math.min(1, carStateOut.boostEnergy + dt * 0.15);
  }
}
