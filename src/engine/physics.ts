import * as THREE from 'three';
import {
  bridgeLocalToWorld,
  groundInfoAt,
  groundNormalAt,
  sampleBridgeAt,
  TerrainSurfaceType,
  WORLD_PLAY_RADIUS,
  worldToBridgeLocal,
} from './terrain';

export interface StaticBoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

export interface StaticCylinderCollider {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export interface DynamicProp {
  id: number;
  kind: 'crate';
  mesh: THREE.Object3D;
  radius: number;
  halfHeight: number;
  mass: number;
  restitution: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  avx: number;
  avy: number;
  avz: number;
  homeX: number;
  homeY: number;
  homeZ: number;
}

export interface VehicleInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  ascend: boolean;
  descend: boolean;
  handbrake: boolean;
  boost: boolean;
  analogThrottle: number; // -1..1
  analogSteer: number; // -1..1
  analogVertical: number; // -1..1
}

export interface CarPhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  angularVel: number;
  steerAngle: number;
  wheelSpin: number;
  speed: number;
  longAccel: number;
  wheelSlip: number; // 0..1 tire slip intensity (heavy accel, heavy brake, boost, or drift)
  boostEnergy: number;
  surface: TerrainSurfaceType;
  waterDepth: number;
  isBoosting: boolean;
  isDrifting: boolean;
  isAirborne: boolean;
  isBraking: boolean;
  isReversing: boolean;
  bodyPitch: number;
  bodyRoll: number;
  slopePitch: number;
  slopeRoll: number;
  suspensionOffset: number;
  suspensionVel: number;
}

export interface HelicopterPhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  yawRate: number;
  pitch: number; // aerodynamic cyclic nose tilt
  roll: number; // aerodynamic bank angle
  rotorRpm: number; // 0..1 normalized
  altitudeAboveGround: number;
  isLanded: boolean;
  speed: number;
}

export interface PhysicsCallbacks {
  onPropHit?: (intensity: number) => void;
  onWallHit?: (intensity: number) => void;
}

const _normal = new THREE.Vector3();

export class WoodlandPhysics {
  public car: CarPhysicsState;
  public ironMan: HelicopterPhysicsState;
  public boxColliders: StaticBoxCollider[] = [];
  public cylinderColliders: StaticCylinderCollider[] = [];
  public props: DynamicProp[] = [];
  private callbacks: PhysicsCallbacks;

  constructor(callbacks: PhysicsCallbacks = {}) {
    this.callbacks = callbacks;
    this.car = this.createCarState(-12, 21, 0.25);
    this.ironMan = this.createHeliState(-18, 18, 0.25);
  }

  public createCarState(x: number, z: number, heading: number): CarPhysicsState {
    const g = groundInfoAt(x, z);
    return {
      x,
      y: g.height,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      heading,
      angularVel: 0,
      steerAngle: 0,
      wheelSpin: 0,
      speed: 0,
      longAccel: 0,
      wheelSlip: 0,
      boostEnergy: 1,
      surface: g.surface,
      waterDepth: g.waterDepth,
      isBoosting: false,
      isDrifting: false,
      isAirborne: false,
      isBraking: false,
      isReversing: false,
      bodyPitch: 0,
      bodyRoll: 0,
      slopePitch: 0,
      slopeRoll: 0,
      suspensionOffset: 0,
      suspensionVel: 0,
    };
  }

  public createHeliState(x: number, z: number, heading: number): HelicopterPhysicsState {
    const g = groundInfoAt(x, z);
    return {
      x,
      y: g.height + 0.14,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      heading,
      yawRate: 0,
      pitch: 0,
      roll: 0,
      rotorRpm: 0.22,
      altitudeAboveGround: 0,
      isLanded: true,
      speed: 0,
    };
  }

  public resetCar(x = -12, z = 21, heading = 0.25): void {
    this.car = this.createCarState(x, z, heading);
  }

  public resetProps(): void {
    for (const p of this.props) {
      p.x = p.homeX;
      p.y = p.homeY;
      p.z = p.homeZ;
      p.vx = p.vy = p.vz = 0;
      p.rx = p.ry = p.rz = 0;
      p.avx = p.avy = p.avz = 0;
      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.rotation.set(0, 0, 0);
    }
  }

  /**
   * Steps realistic 4x4 terrain-following vehicle physics.
   */
  public stepCar(
    dt: number,
    input: VehicleInputState,
    active: boolean,
    weatherGripFactor = 1.0,
  ): void {
    const c = this.car;

    const throttleInput = active
      ? Math.abs(input.analogThrottle) > 0.04
        ? THREE.MathUtils.clamp(input.analogThrottle, -1, 1)
        : (input.forward ? 1 : 0) - (input.backward ? 1 : 0)
      : 0;

    const steerInput = active
      ? Math.abs(input.analogSteer) > 0.04
        ? THREE.MathUtils.clamp(input.analogSteer, -1, 1)
        : (input.left ? 1 : 0) - (input.right ? 1 : 0)
      : 0;

    const handbrake = active && input.handbrake;
    const boostPressed = active && input.boost;

    const fwdX = -Math.sin(c.heading);
    const fwdZ = -Math.cos(c.heading);
    const rightX = Math.cos(c.heading);
    const rightZ = -Math.sin(c.heading);

    let forwardVel = c.vx * fwdX + c.vz * fwdZ;
    let lateralVel = c.vx * rightX + c.vz * rightZ;

    // Surface-specific realistic physics coefficients (scaled subtly by snow/rain weather)
    const baseGrip =
      c.surface === 'bridge'
        ? 11.2
        : c.surface === 'trail'
          ? 8.8
          : c.surface === 'water'
            ? 5.2
            : 7.4;
    const surfaceGrip = baseGrip * weatherGripFactor;
    const surfaceDrag =
      c.surface === 'water' ? 3.8 : c.surface === 'grass' ? 1.85 : 1.35;

    const wantsBoost = boostPressed && throttleInput > 0.1 && c.boostEnergy > 0.03;
    c.isBoosting = wantsBoost;
    c.boostEnergy = wantsBoost
      ? Math.max(0, c.boostEnergy - dt * 0.36)
      : Math.min(1, c.boostEnergy + dt * 0.22);

    const maxSpeed = (wantsBoost ? 29 : 21) * (c.surface === 'water' ? 0.52 : 1.0);
    const maxReverse = 10;
    const accelForce = wantsBoost ? 32 : 21;
    const brakeForce = 34;

    c.isBraking = false;
    c.isReversing = false;

    // Sample terrain normal for real hill gravity & slope tilt
    groundNormalAt(c.x, c.z, _normal);
    const slopeAlongForward = -(_normal.x * fwdX + _normal.z * fwdZ);
    const slopeAlongRight = -(_normal.x * rightX + _normal.z * rightZ);

    if (!c.isAirborne) {
      // Natural downhill acceleration / uphill resistance
      forwardVel += slopeAlongForward * 12.5 * dt;

      if (throttleInput > 0.02) {
        if (forwardVel < -0.5) {
          forwardVel += brakeForce * dt;
          c.isBraking = true;
        } else {
          forwardVel += accelForce * throttleInput * dt;
        }
      } else if (throttleInput < -0.02) {
        if (forwardVel > 0.8) {
          forwardVel -= brakeForce * dt;
          c.isBraking = true;
        } else {
          forwardVel += 15 * throttleInput * dt;
          c.isReversing = true;
        }
      } else {
        forwardVel *= Math.exp(-surfaceDrag * dt);
        if (Math.abs(forwardVel) < 0.05 && Math.abs(slopeAlongForward) < 0.08) {
          forwardVel = 0;
        }
      }

      if (handbrake) {
        c.isBraking = true;
        forwardVel *= Math.exp(-3.4 * dt);
      }

      forwardVel = THREE.MathUtils.clamp(forwardVel, -maxReverse, maxSpeed);

      // Steering dynamics with speed sensitivity & natural off-road slip
      const targetSteer = steerInput * 0.56;
      c.steerAngle = THREE.MathUtils.damp(c.steerAngle, targetSteer, 10, dt);

      const speedAbs = Math.abs(forwardVel);
      const turnDir = forwardVel >= -0.2 ? 1 : -1;
      const steerEff = THREE.MathUtils.clamp(speedAbs / 3.8, 0, 1);
      const driftTurn = handbrake ? 1.42 : 1.0;
      const highSpeedTaper = 1 / (1 + speedAbs * 0.028);

      const targetYaw = c.steerAngle * 3.75 * steerEff * turnDir * driftTurn * highSpeedTaper;
      c.angularVel = THREE.MathUtils.damp(c.angularVel, targetYaw, 10, dt);
      c.heading += c.angularVel * dt;

      const latGrip = handbrake ? 2.2 : surfaceGrip;
      lateralVel *= Math.exp(-latGrip * dt);
      c.isDrifting =
        (handbrake && speedAbs > 6) || (Math.abs(lateralVel) > 3.6 && speedAbs > 7);

      const nFwdX = -Math.sin(c.heading);
      const nFwdZ = -Math.cos(c.heading);
      const nRightX = Math.cos(c.heading);
      const nRightZ = -Math.sin(c.heading);
      c.vx = nFwdX * forwardVel + nRightX * lateralVel;
      c.vz = nFwdZ * forwardVel + nRightZ * lateralVel;
    }

    const prevX = c.x;
    const prevZ = c.z;
    c.x += c.vx * dt;
    c.z += c.vz * dt;

    // Collisions with cabins, trees, boulders & valley rim
    this.resolveGroundCollisions(c, prevX, prevZ, 1.52);

    // Terrain & bridge elevation integration
    const gInfo = groundInfoAt(c.x, c.z);
    c.surface = gInfo.surface;
    c.waterDepth = gInfo.waterDepth;

    if (!c.isAirborne) {
      const drop = c.y - gInfo.height;
      // Never launch falsely airborne on wooden bridge arches; keep tires planted smoothly across planks
      if (drop > 0.55 && gInfo.surface !== 'bridge' && Math.abs(forwardVel) > 10) {
        c.isAirborne = true;
      } else {
        const bumpVel = (gInfo.height - c.y) / Math.max(dt, 0.008);
        const suspKick = gInfo.surface === 'bridge' ? 0.024 : 0.048;
        c.suspensionVel -= THREE.MathUtils.clamp(bumpVel * suspKick, -0.55, 0.55);
        c.y = THREE.MathUtils.damp(c.y, gInfo.height, gInfo.surface === 'bridge' ? 28 : 24, dt);
        if (Math.abs(c.y - gInfo.height) < 0.03) c.y = gInfo.height;
        c.vy = bumpVel;
      }
    }

    if (c.isAirborne) {
      c.vy -= 22 * dt;
      c.y += c.vy * dt;
      if (c.y <= gInfo.height) {
        const impact = Math.abs(c.vy);
        c.y = gInfo.height;
        c.vy = 0;
        c.isAirborne = false;
        c.suspensionVel -= Math.min(impact * 0.14, 1.9);
      }
    }

    // Second-order spring suspension & realistic 3D slope alignment
    const springF = -115 * c.suspensionOffset - 13 * c.suspensionVel;
    c.suspensionVel += springF * dt;
    c.suspensionOffset = THREE.MathUtils.clamp(c.suspensionOffset + c.suspensionVel * dt, -0.18, 0.16);

    const prevSpd = c.speed;
    c.speed = c.vx * (-Math.sin(c.heading)) + c.vz * (-Math.cos(c.heading));
    const longAccel = THREE.MathUtils.clamp((c.speed - prevSpd) / Math.max(dt, 0.008), -22, 22);
    c.longAccel = longAccel;

    // Quantify real tire slip (0..1) for fading skid marks & terrain-deforming wheel ruts
    if (!c.isAirborne && c.surface !== 'water') {
      const accelSlip =
        throttleInput > 0.45 && Math.abs(c.speed) < 12 && longAccel > 7.5
          ? THREE.MathUtils.clamp((longAccel - 7.5) / 11, 0, 0.85)
          : c.isBoosting && Math.abs(c.speed) > 2
            ? 0.72
            : 0;
      const brakeSlip =
        c.isBraking && Math.abs(c.speed) > 3.2
          ? THREE.MathUtils.clamp(Math.abs(longAccel) / 14 + (handbrake ? 0.45 : 0.25), 0.35, 1.0)
          : 0;
      const driftSlip = c.isDrifting ? 0.95 : THREE.MathUtils.clamp((Math.abs(lateralVel) - 1.8) / 4.2, 0, 0.85);
      const targetSlip = Math.min(1, Math.max(accelSlip, brakeSlip, driftSlip));
      c.wheelSlip = THREE.MathUtils.damp(c.wheelSlip, targetSlip, 12, dt);
    } else {
      c.wheelSlip = THREE.MathUtils.damp(c.wheelSlip, 0, 14, dt);
    }

    c.bodyPitch = THREE.MathUtils.damp(c.bodyPitch, -longAccel * 0.0042, 9, dt);
    c.bodyRoll = THREE.MathUtils.damp(
      c.bodyRoll,
      THREE.MathUtils.clamp(c.angularVel * c.speed * 0.0048, -0.13, 0.13),
      9,
      dt,
    );

    const targetSlopePitch = Math.atan2(slopeAlongForward, 1) * 0.92;
    const targetSlopeRoll = -Math.atan2(slopeAlongRight, 1) * 0.92;
    c.slopePitch = THREE.MathUtils.damp(c.slopePitch, c.isAirborne ? 0 : targetSlopePitch, 11, dt);
    c.slopeRoll = THREE.MathUtils.damp(c.slopeRoll, c.isAirborne ? 0 : targetSlopeRoll, 11, dt);

    c.wheelSpin -= (c.speed * dt) / 0.46;
  }

  public stepIronMan(dt: number, input: VehicleInputState, active: boolean, elapsed: number): void {
    const im = this.ironMan;
    const groundH = groundInfoAt(im.x, im.z).height + 0.05;
    im.altitudeAboveGround = Math.max(0, im.y - groundH);

    const throttleInput = active
      ? Math.abs(input.analogThrottle) > 0.04
        ? THREE.MathUtils.clamp(input.analogThrottle, -1, 1)
        : (input.forward ? 1 : 0) - (input.backward ? 1 : 0)
      : 0;

    const steerInput = active
      ? Math.abs(input.analogSteer) > 0.04
        ? THREE.MathUtils.clamp(input.analogSteer, -1, 1)
        : (input.left ? 1 : 0) - (input.right ? 1 : 0)
      : 0;

    const vertInput = active
      ? Math.abs(input.analogVertical) > 0.04
        ? THREE.MathUtils.clamp(input.analogVertical, -1, 1)
        : (input.ascend ? 1 : 0) - (input.descend ? 1 : 0)
      : 0;

    const boosting = active && input.boost;
    im.rotorRpm = boosting ? 1.0 : active ? 0.8 : 0.0;

    if (im.isLanded && active && (vertInput > 0.05 || Math.abs(throttleInput) > 0.05)) {
      im.isLanded = false;
      im.vy = vertInput > 0.05 ? 6.4 : 4.2;
    }

    if (!im.isLanded) {
      // Movie-style agile yaw turning + dynamic roll bank
      const desiredYawRate = steerInput * (boosting ? 2.2 : 2.8);
      im.yawRate = THREE.MathUtils.damp(im.yawRate, desiredYawRate, 10, dt);
      im.heading += im.yawRate * dt;

      const fwdX = -Math.sin(im.heading);
      const fwdZ = -Math.cos(im.heading);

      // Real-time 3D aerodynamic flight physics:
      // - Real gravity (9.81 m/s^2)
      // - 3D thrust vectoring & aerodynamic wing-body lift
      // - Quadratic-style air drag across all 3 axes
      const gravity = 9.81;
      const spd = Math.hypot(im.vx, im.vy, im.vz);
      const horizSpd = Math.hypot(im.vx, im.vz);

      // Aerodynamic lift increases with forward speed when tilted into flight
      const aeroLift = Math.min(gravity * 0.65, horizSpd * 0.22);
      const hoverThrust = active ? Math.max(0, gravity - aeroLift) : gravity * 0.65;
      const verticalThrust = active ? vertInput * (boosting ? 30 : 21) : 0;
      const verticalDamp = -im.vy * 1.45;
      im.vy += (hoverThrust + aeroLift + verticalThrust + verticalDamp - gravity) * dt;

      // Subtle hover stabilization micro-bob + high-speed aerodynamic wind buffeting
      if (active && Math.abs(vertInput) < 0.05 && horizSpd < 2.0) {
        im.vy += Math.sin(elapsed * 3.0) * 0.75 * dt;
      } else if (horizSpd > 8.0) {
        const gust = (horizSpd - 8.0) * 0.04;
        im.vy += Math.sin(elapsed * 11.3) * gust * dt;
      }

      // Horizontal thrust + quadratic aerodynamic drag (natural terminal velocity)
      const maxAccel = boosting ? 66 : 38;
      im.vx += fwdX * throttleInput * maxAccel * dt;
      im.vz += fwdZ * throttleInput * maxAccel * dt;

      const quadDrag = 1 + spd * 0.025;
      const airDrag = Math.exp(-1.15 * quadDrag * dt);
      im.vx *= airDrag;
      im.vz *= airDrag;

      im.x += im.vx * dt;
      im.y += im.vy * dt;
      im.z += im.vz * dt;

      // Full-map flight perimeter & 72m ceiling
      const distCenter = Math.hypot(im.x, im.z);
      if (distCenter > WORLD_PLAY_RADIUS + 20) {
        const nx = im.x / distCenter;
        const nz = im.z / distCenter;
        im.x = nx * (WORLD_PLAY_RADIUS + 20);
        im.z = nz * (WORLD_PLAY_RADIUS + 20);
        im.vx *= 0.5;
        im.vz *= 0.5;
      }
      if (im.y > groundH + 72) {
        im.y = groundH + 72;
        im.vy = Math.min(0, im.vy);
      }

      // Prevent clipping through cabin rooftops when flying low
      for (let i = 0; i < this.boxColliders.length; i++) {
        const box = this.boxColliders[i];
        if (im.y < box.height + 0.5) {
          const cx = THREE.MathUtils.clamp(im.x, box.minX - 1.2, box.maxX + 1.2);
          const cz = THREE.MathUtils.clamp(im.z, box.minZ - 1.2, box.maxZ + 1.2);
          if (Math.abs(im.x - cx) < 0.01 && Math.abs(im.z - cz) < 0.01) {
            im.y = Math.max(im.y, box.height + 0.5);
            im.vy = Math.max(0, im.vy);
          }
        }
      }

      // Movie-style flight posture:
      // - Upright hover when stationary
      // - Horizontal supersonic flight (-1.32 rad) when cruising/boosting
      // - Climb nose-up / power-dive nose-down pitch response to vertical thrust
      // - Air-brake flare (+0.28 rad) when decelerating/reversing
      const newSpd = Math.hypot(im.vx, im.vz);
      const nearGroundFlare = THREE.MathUtils.smoothstep(im.y - groundH, 0.2, 2.2);
      let desiredPitch = 0;
      if (throttleInput < -0.05) {
        desiredPitch = 0.28;
      } else {
        const diveFactor = THREE.MathUtils.clamp(newSpd / (boosting ? 18 : 25), 0, 1);
        const climbTilt = vertInput * 0.28;
        desiredPitch = (-diveFactor * (boosting ? 1.32 : 0.92) + climbTilt) * nearGroundFlare;
      }
      const desiredRoll = steerInput * THREE.MathUtils.clamp(0.25 + newSpd * 0.02, 0.25, 0.68);
      im.pitch = THREE.MathUtils.damp(im.pitch, desiredPitch, 7.5, dt);
      im.roll = THREE.MathUtils.damp(im.roll, desiredRoll, 9.0, dt);

      // Smooth touchdown
      const newGroundH = groundInfoAt(im.x, im.z).height + 0.05;
      if (im.y <= newGroundH) {
        im.y = newGroundH;
        im.vy = 0;
        if (vertInput <= -0.05 || !active) {
          im.isLanded = true;
          im.vx *= 0.6;
          im.vz *= 0.6;
        }
      }
    } else {
      im.y = THREE.MathUtils.damp(im.y, groundH, 14, dt);
      im.vx *= Math.exp(-8 * dt);
      im.vz *= Math.exp(-8 * dt);
      im.vy = 0;
      im.pitch = THREE.MathUtils.damp(im.pitch, 0, 8, dt);
      im.roll = THREE.MathUtils.damp(im.roll, 0, 8, dt);
      im.yawRate = 0;
    }

    im.altitudeAboveGround = Math.max(0, im.y - groundInfoAt(im.x, im.z).height);
    im.speed = Math.hypot(im.vx, im.vz);
  }

  private resolveGroundCollisions(
    c: CarPhysicsState,
    prevX: number,
    prevZ: number,
    radius: number,
  ): void {
    // 1. Box colliders (Cabins & structures)
    for (let i = 0; i < this.boxColliders.length; i++) {
      const box = this.boxColliders[i];
      if (c.y > box.height + 0.5) continue;
      const cx = THREE.MathUtils.clamp(c.x, box.minX, box.maxX);
      const cz = THREE.MathUtils.clamp(c.z, box.minZ, box.maxZ);
      const dx = c.x - cx;
      const dz = c.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < radius * radius) {
        const d = Math.sqrt(dSq);
        const nx = d > 0.001 ? dx / d : (prevX - (box.minX + box.maxX) * 0.5) || 1;
        const nz = d > 0.001 ? dz / d : (prevZ - (box.minZ + box.maxZ) * 0.5) || 0;
        const len = Math.hypot(nx, nz) || 1;
        const unx = nx / len;
        const unz = nz / len;
        c.x += unx * (radius - d);
        c.z += unz * (radius - d);
        const vn = c.vx * unx + c.vz * unz;
        if (vn < 0) {
          c.vx -= unx * vn * 1.25;
          c.vz -= unz * vn * 1.25;
          if (Math.abs(vn) > 3.2) this.callbacks.onWallHit?.(Math.min(Math.abs(vn) / 18, 1));
        }
      }
    }

    // 2. Cylindrical colliders (Tree trunks & large boulders)
    for (let i = 0; i < this.cylinderColliders.length; i++) {
      const cyl = this.cylinderColliders[i];
      const dx = c.x - cyl.x;
      const dz = c.z - cyl.z;
      const minD = radius + cyl.radius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD && dSq > 0.0001) {
        const d = Math.sqrt(dSq);
        const nx = dx / d;
        const nz = dz / d;
        c.x += nx * (minD - d);
        c.z += nz * (minD - d);
        const vn = c.vx * nx + c.vz * nz;
        if (vn < 0) {
          c.vx -= nx * vn * 1.25;
          c.vz -= nz * vn * 1.25;
          if (Math.abs(vn) > 3.2) this.callbacks.onWallHit?.(Math.min(Math.abs(vn) / 18, 1));
        }
      }
    }

    // 2.5 Wooden Bridge Guardrail Containment (uses exact Three.js local/world rotation transforms!)
    const prevBridge = sampleBridgeAt(prevX, prevZ);
    const currBridge = sampleBridgeAt(c.x, c.z);
    const activeBridge = prevBridge.onBridge
      ? prevBridge
      : currBridge.onBridge
        ? currBridge
        : null;
    if (activeBridge && activeBridge.bridge) {
      const b = activeBridge.bridge;
      const { lx, lz } = worldToBridgeLocal(b, c.x, c.z);
      const maxRailZ = b.width * 0.5 - 1.15;

      // Only clamp while inside the actual span so bridge entrances smoothly funnel traffic
      if (Math.abs(lx) <= b.length * 0.5 - 0.55 && Math.abs(lz) > maxRailZ) {
        const clampedZ = Math.sign(lz) * maxRailZ;
        const clampedWorld = bridgeLocalToWorld(b, lx, clampedZ);
        c.x = clampedWorld.x;
        c.z = clampedWorld.z;

        // Inward guardrail normal in bridge local space is (0, 0, -sign(lz)) -> world via makeRotationY(b.rotationY)
        const railNx = -Math.sign(lz) * Math.sin(b.rotationY);
        const railNz = -Math.sign(lz) * Math.cos(b.rotationY);
        const vn = c.vx * railNx + c.vz * railNz;
        if (vn < 0) {
          c.vx -= railNx * vn * 1.12;
          c.vz -= railNz * vn * 1.12;
          if (Math.abs(vn) > 3.5) {
            this.callbacks.onWallHit?.(Math.min(Math.abs(vn) / 20, 0.7));
          }
        }
      }
    }

    // 3. Soft natural valley mountain rim boundary
    const distCenter = Math.hypot(c.x, c.z);
    if (distCenter > WORLD_PLAY_RADIUS) {
      const nx = c.x / distCenter;
      const nz = c.z / distCenter;
      c.x = nx * WORLD_PLAY_RADIUS;
      c.z = nz * WORLD_PLAY_RADIUS;
      const vn = c.vx * nx + c.vz * nz;
      if (vn > 0) {
        c.vx -= nx * vn * 1.3;
        c.vz -= nz * vn * 1.3;
      }
    }
  }

  public stepDynamicProps(dt: number): void {
    const c = this.car;
    const carR = 1.6;
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      const minD = carR + p.radius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD && Math.abs(p.y - (c.y + 0.8)) < 1.6) {
        const d = Math.sqrt(dSq) || 0.01;
        const nx = dx / d;
        const nz = dz / d;
        p.x += nx * (minD - d);
        p.z += nz * (minD - d);
        const spd = Math.hypot(c.vx, c.vz);
        p.vx = c.vx * 0.7 + nx * Math.max(4, spd * 1.1);
        p.vz = c.vz * 0.7 + nz * Math.max(4, spd * 1.1);
        p.vy = Math.max(p.vy, 2.5 + spd * 0.16);
        p.avx += (Math.random() - 0.5) * 10;
        p.avz += (Math.random() - 0.5) * 10;
        this.callbacks.onPropHit?.(Math.min(spd / 16, 1));
      }

      const spdSq = p.vx * p.vx + p.vy * p.vy + p.vz * p.vz;
      if (spdSq < 0.002) continue;

      p.vy -= 21 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.avx * dt;
      p.ry += p.avy * dt;
      p.rz += p.avz * dt;

      const floorY = groundInfoAt(p.x, p.z).height + p.halfHeight;
      if (p.y < floorY) {
        p.y = floorY;
        p.vy = p.vy < -1.2 ? -p.vy * p.restitution : 0;
        p.vx *= Math.exp(-4.5 * dt);
        p.vz *= Math.exp(-4.5 * dt);
        p.avx *= Math.exp(-5 * dt);
        p.avz *= Math.exp(-5 * dt);
      }

      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.rotation.set(p.rx, p.ry, p.rz);
    }
  }
}
