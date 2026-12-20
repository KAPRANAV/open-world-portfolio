import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { WORLD_ZONES } from '../data/portfolioData';
import {
  CameraMode,
  EnvironmentPreset,
  HeadlightMode,
  MobileControlInput,
  PortfolioZoneId,
  TelemetrySnapshot,
  VehicleMode,
} from '../types/portfolio';
import { ProceduralAudioEngine } from './audio';
import { buildForestWorld, ForestWorldBundle } from './forestGenerator';
import { createHeroIronMan, HeroIronManRig } from './ironManModel';
import { createGroundRouteGuide, GroundRouteGuide } from './navigation';
import { VehicleInputState, WoodlandPhysics } from './physics';
import { RapierPortfolioCar } from './rapierCar';
import { terrainHeightAt } from './terrain';
import { createForestTextureLibrary, ForestTextureLibrary } from './textures';
import { createTireTrackSystem, TireTrackSystem } from './tireTracks';
import { resetAssetQueue, signalInitialWorldReady } from './assetQueue';

interface ParticleSlot {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  color: THREE.Color;
}

export interface WorldEngineCallbacks {
  onTelemetry: (snapshot: TelemetrySnapshot) => void;
  onZoneTrigger?: (zoneId: PortfolioZoneId) => void;
  onVehicleModeChange?: (mode: VehicleMode) => void;
  onWebGlError?: (reason: string) => void;
  onReady?: () => void;
}

const _camTargetPos = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _projScreenMat = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _dummy = new THREE.Object3D();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _sunDir = new THREE.Vector3();

const ENV_PRESET_HOURS: Record<EnvironmentPreset, number> = {
  day: 13.2,
  evening: 17.75,
  night: 22.6,
  snowfall: 14.8,
  rainy: 16.5,
  sakura: 11.4,
};

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class WorldEngine {
  private container: HTMLElement;
  private callbacks: WorldEngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private isMobileDevice: boolean;
  private targetDpr: number;
  private adaptiveDpr: number;
  private dprCheckAccum = 0;
  private tabHidden = typeof document !== 'undefined' ? document.hidden : false;
  private textures: ForestTextureLibrary;
  private world: ForestWorldBundle;
  private rapierCar: RapierPortfolioCar;
  private ironManRig: HeroIronManRig;
  private physics: WoodlandPhysics;
  private audio: ProceduralAudioEngine;

  // Lighting & Sky
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;
  private skyMat: THREE.ShaderMaterial;
  private skyMesh: THREE.Mesh;
  private envTexture: THREE.Texture | null = null;

  // Particle Pool (trail dust, water splash, rotor downwash)
  private particleMesh: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;
  private particleEmitTimer = 0;

  // Ground Navigation Route Guide & Dynamic Tire Skid Marks / Ruts
  private routeGuide: GroundRouteGuide;
  private tireTracks: TireTrackSystem;
  private activeRouteZone: PortfolioZoneId | null = null;
  private routeDistanceM = 0;
  private routeRefreshTimer = 0;

  // Runtime State
  private worldSeed = 202607;
  private vehicleMode: VehicleMode = 'car';
  private environmentPreset: EnvironmentPreset = 'sakura';
  private headlightMode: HeadlightMode = 'on';
  private timeOfDay = 11.4; // Sakura spring blossom environment on load
  private autoCycleTime = false;
  private cameraMode: CameraMode = 'chase';
  private camYawOffset = 0;
  private camPitchOffset = 0;
  private camOrbitLastInput = -10;
  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private paused = false;
  private disposed = false;
  private frameId = 0;
  private lastNow = 0;
  private elapsed = 0;
  private physicsAccum = 0;
  private telemetryTimer = 0;
  private hornPulseTimer = 0;
  private thunderTimer = 4.5;
  private thunderFlash = 0;
  private thunderSoundDelay = -1;
  private pendingThunderIntensity = 1.0;
  private fpsSamples = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private activeChunks = 0;
  private activeZone: PortfolioZoneId | null = null;
  private currentNightFactor = 0;
  private camCurrentLook = new THREE.Vector3(-12, 2, 18);

  private keys: VehicleInputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    ascend: false,
    descend: false,
    handbrake: false,
    boost: false,
    analogThrottle: 0,
    analogSteer: 0,
    analogVertical: 0,
  };

  constructor(container: HTMLElement, callbacks: WorldEngineCallbacks) {
    resetAssetQueue();
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    this.isMobileDevice =
      window.innerWidth < 768 || (navigator.maxTouchPoints > 0 && window.innerWidth < 1024);
    this.targetDpr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, this.isMobileDevice ? 1.25 : 1.5);
    this.adaptiveDpr = this.targetDpr;
    this.audio = new ProceduralAudioEngine();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.isMobileDevice,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(this.adaptiveDpr);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
    );

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.cursor = 'grab';

    // Scene, Camera, Misty Forest Horizon Fog & RoomEnvironment IBL
    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(0xd8ccb8, 0.0052);
    this.scene.fog = this.fog;

    const aspect =
      (container.clientWidth || window.innerWidth) /
      Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.35, 480);
    this.camera.position.set(-14, 7.5, 32);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.62;
    pmrem.dispose();

    // Procedural Atmospheric Forest Sky Dome with Sun Disc, Drifting Clouds & Starry Night
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(0x3a7ec4) },
        uHorizonColor: { value: new THREE.Color(0xdfd3be) },
        uSunDir: { value: new THREE.Vector3(0.4, 0.55, 0.5).normalize() },
        uSunColor: { value: new THREE.Color(0xfff1cf) },
        uNightFactor: { value: 0 },
        uCloudCover: { value: 0.34 },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        uniform float uCloudCover;
        uniform float uTime;
        varying vec3 vDir;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float hash2(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash2(i + vec2(0.0, 0.0)), hash2(i + vec2(1.0, 0.0)), u.x),
            mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 3; i++) {
            v += a * noise2(p);
            p = p * 2.03 + vec2(13.7, 7.3);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vDir);
          float h = clamp(dir.y * 1.15, 0.0, 1.0);
          vec3 sky = mix(uHorizonColor, uTopColor, pow(h, 0.52));

          // Soft Mie atmospheric horizon scatter
          float horizonScatter = pow(1.0 - max(dir.y, 0.0), 3.6);
          sky = mix(sky, uHorizonColor * 1.06, horizonScatter * 0.45);

          vec3 sunDirN = normalize(uSunDir);
          float sunDot = max(dot(dir, sunDirN), 0.0);
          sky += uSunColor * pow(sunDot, 28.0) * 0.42 * (1.0 - uCloudCover * 0.55);
          sky += uSunColor * smoothstep(0.9968, 0.9994, sunDot) * 1.45 * (1.0 - uCloudCover * 0.7);

          // Procedural drifting cloud layer above horizon
          if (dir.y > 0.02) {
            vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.15 + vec2(uTime * 0.012, uTime * 0.004);
            float n = fbm(cloudUv);
            float cloudMask = smoothstep(0.72 - uCloudCover * 0.45, 0.92 - uCloudCover * 0.25, n);
            cloudMask *= smoothstep(0.02, 0.2, dir.y);
            vec3 cloudBase = mix(uHorizonColor * 0.95, vec3(0.98, 0.97, 0.95), 1.0 - uNightFactor * 0.78);
            cloudBase += uSunColor * pow(sunDot, 8.0) * 0.28;
            sky = mix(sky, cloudBase, cloudMask * (0.45 + uCloudCover * 0.4));
          }

          if (uNightFactor > 0.06 && dir.y > 0.05) {
            vec3 cell = floor(dir * 165.0);
            float star = step(0.9962, hash(cell));
            float starVis = (1.0 - uCloudCover * 0.75);
            sky += vec3(0.86, 0.94, 1.0) * star * uNightFactor * starVis * smoothstep(0.05, 0.28, dir.y);
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(320, 24, 16), this.skyMat);
    this.scene.add(this.skyMesh);

    // Warm-Cool Sunlight + Forest Canopy Hemisphere Fill
    this.hemiLight = new THREE.HemisphereLight(0x9ecdf5, 0x455c35, 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.sunLight.castShadow = !this.isSoftwareGl;
    const shadowSize = this.isMobileDevice ? 1024 : 1280;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 165;
    const d = 44;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight, this.sunLight.target);

    // Procedural Textures, Both Realistic Vehicles & Living Forest Valley
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createForestTextureLibrary(maxAniso);

    this.physics = new WoodlandPhysics({
      onPropHit: (intensity) => this.audio.playImpact(intensity),
      onWallHit: (intensity) => this.audio.playImpact(intensity),
    });

    this.ironManRig = createHeroIronMan(this.isSoftwareGl);
    this.ironManRig.root.visible = this.vehicleMode === 'ironman';
    this.scene.add(this.ironManRig.root);

    this.world = buildForestWorld(
      this.worldSeed,
      this.textures,
      maxAniso,
      this.isSoftwareGl,
      this.isMobileDevice,
    );
    this.scene.add(this.world.root);
    this.syncPhysicsFromWorld();

    this.rapierCar = new RapierPortfolioCar(this.isSoftwareGl);
    this.rapierCar.root.visible = this.vehicleMode === 'car';
    this.scene.add(this.rapierCar.root);
    this.rapierCar
      .init(
        this.physics.car.x,
        this.physics.car.z,
        this.physics.car.heading,
        this.physics.boxColliders,
        this.physics.cylinderColliders,
      )
      .then(() => {
        // Rapier car ready — unblock background trees, Iron Man & wildlife streaming
        signalInitialWorldReady();
        this.callbacks.onReady?.();
      })
      .catch((err) => {
        console.error('Failed to initialize Rapier car:', err);
        signalInitialWorldReady();
        this.callbacks.onReady?.();
      });

    // 3D Ground Navigation Chevron Ribbon & Destination Guide Pillar
    this.routeGuide = createGroundRouteGuide();
    this.scene.add(this.routeGuide.mesh, this.routeGuide.beaconBeam);

    // Dynamic Fading Tire Skid Marks & Soil Rut Ribbons
    this.tireTracks = createTireTrackSystem(this.textures);
    this.scene.add(this.tireTracks.mesh);

    // Zero-GC Particle Pool (96 particles for trail dust, river splash & helicopter downwash)
    const pGeo = new THREE.DodecahedronGeometry(0.28, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72 });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, 96);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < 96; i++) {
      this.particles.push({
        active: false,
        age: 0,
        life: 0.65,
        x: 0,
        y: -60,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 0,
        color: new THREE.Color(0xcabca6),
      });
      _dummy.position.set(0, -60, 0);
      _dummy.scale.set(0.001, 0.001, 0.001);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, this.particles[i].color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);

    this.world.setEnvironmentTheme(this.environmentPreset);
    this.updateDayNightLighting();
    this.world.updateLivingWorld(
      0,
      0,
      this.currentNightFactor,
      this.physics.car.x,
      this.physics.car.y,
      this.physics.car.z,
      this.physics.car.heading,
      8,
      false,
    );
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('pointercancel', this.handlePointerUp);

    this.lastNow = performance.now();
    this.scheduleNextFrame();
  }

  private syncPhysicsFromWorld(): void {
    this.physics.boxColliders = this.world.boxColliders;
    this.physics.cylinderColliders = this.world.cylinderColliders;
    this.physics.props = this.world.props;
  }

  public setVehicleMode(mode: VehicleMode): void {
    if (this.vehicleMode === mode) return;
    this.vehicleMode = mode;
    this.clearKeyboardInputs();
    this.ironManRig.root.visible = mode === 'ironman';
    this.rapierCar.root.visible = mode === 'car';
    if (mode === 'ironman') {
      const c = this.physics.car;
      const im = this.physics.ironMan;
      im.x = c.x;
      im.z = c.z;
      im.y = c.y + 0.15;
      im.heading = c.heading;
      im.vx = 0;
      im.vy = 0;
      im.vz = 0;
      im.isLanded = true;
      this.ironManRig.ensureLoaded();
      this.ironManRig.triggerFlyEmote();
    }
    this.callbacks.onVehicleModeChange?.(mode);
  }

  public toggleVehicleMode(): VehicleMode {
    const next: VehicleMode = this.vehicleMode === 'car' ? 'ironman' : 'car';
    this.setVehicleMode(next);
    return next;
  }

  public setTimeOfDay(hours: number): void {
    this.timeOfDay = ((hours % 24) + 24) % 24;
    this.updateDayNightLighting();
  }

  public setEnvironmentPreset(preset: EnvironmentPreset): void {
    this.autoCycleTime = false;
    this.environmentPreset = preset;
    if (preset === 'rainy') {
      this.thunderTimer = 1.6;
      this.thunderFlash = 0;
      this.thunderSoundDelay = -1;
    } else {
      this.thunderFlash = 0;
      this.thunderSoundDelay = -1;
    }
    this.world.setEnvironmentTheme(preset);
    this.setTimeOfDay(ENV_PRESET_HOURS[preset]);
  }

  public setHeadlightMode(mode: HeadlightMode): void {
    this.headlightMode = mode;
    this.updateDayNightLighting();
  }

  public cycleHeadlightMode(): HeadlightMode {
    const order: HeadlightMode[] = ['on', 'auto', 'off'];
    const next = order[(order.indexOf(this.headlightMode) + 1) % order.length];
    this.setHeadlightMode(next);
    return next;
  }

  public setAutoCycleTime(enabled: boolean): void {
    this.autoCycleTime = enabled;
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.camYawOffset = 0;
    this.camPitchOffset = 0;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) this.clearKeyboardInputs();
  }

  public setMobileInput(input: MobileControlInput): void {
    this.keys.analogThrottle = input.throttle;
    this.keys.analogSteer = input.steer;
    this.keys.analogVertical = input.vertical;
    this.keys.boost = input.boost;
    this.keys.handbrake = input.handbrake;
  }

  /**
   * Sets a live 3D glowing ground route path to the chosen portfolio destination so the user
   * drives/flies there along the forest trails & bridges (never teleports!).
   */
  public setNavigationRoute(zoneId: PortfolioZoneId | null): void {
    this.activeRouteZone = zoneId;
    const activeX =
      this.vehicleMode === 'ironman' ? this.physics.ironMan.x : this.physics.car.x;
    const activeZ =
      this.vehicleMode === 'ironman' ? this.physics.ironMan.z : this.physics.car.z;
    this.routeDistanceM = this.routeGuide.updatePath(activeX, activeZ, zoneId);
    this.routeRefreshTimer = 0;
  }

  public resetVehicles(): void {
    this.physics.resetCar(-12, 21, 0.25);
    this.physics.resetProps();
    this.tireTracks.clear();
    this.world.resetTerrainDeformation();
  }

  public toggleAudio(): boolean {
    return this.audio.toggle();
  }

  public honkHorn(): void {
    this.audio.playHorn();
    this.hornPulseTimer = 1.9; // Loud acoustic horn pulse startles nearby forest wildlife into foliage!
    if (this.vehicleMode === 'car') {
      this.physics.car.suspensionVel += 1.25;
    }
  }

  private clearKeyboardInputs(): void {
    this.keys.forward = false;
    this.keys.backward = false;
    this.keys.left = false;
    this.keys.right = false;
    this.keys.ascend = false;
    this.keys.descend = false;
    this.keys.handbrake = false;
    this.keys.boost = false;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keys.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keys.backward = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keys.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keys.right = true;
        break;
      case 'Space':
        if (!this.paused) e.preventDefault();
        this.keys.handbrake = true;
        this.keys.ascend = true;
        break;
      case 'KeyQ':
        this.keys.ascend = true;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.keys.boost = true;
        this.keys.descend = true;
        break;
      case 'KeyC':
        this.keys.descend = true;
        break;
      case 'KeyV':
        if (!e.repeat && !this.paused) this.toggleVehicleMode();
        break;
      case 'KeyR':
        if (!e.repeat && !this.paused) this.resetVehicles();
        break;
      case 'KeyF':
        if (!e.repeat && !this.paused) this.honkHorn();
        break;
      case 'KeyL':
        if (!e.repeat && !this.paused) this.cycleHeadlightMode();
        break;
      case 'KeyE':
      case 'Enter':
        if (!e.repeat && !this.paused && this.activeZone) {
          this.callbacks.onZoneTrigger?.(this.activeZone);
        }
        break;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keys.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keys.backward = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keys.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keys.right = false;
        break;
      case 'Space':
        this.keys.handbrake = false;
        this.keys.ascend = false;
        break;
      case 'KeyQ':
        this.keys.ascend = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.keys.boost = false;
        this.keys.descend = false;
        break;
      case 'KeyC':
        this.keys.descend = false;
        break;
    }
  };

  private handleWindowBlur = (): void => {
    this.clearKeyboardInputs();
  };

  private handleVisibilityChange = (): void => {
    this.tabHidden = document.hidden;
    if (this.tabHidden) {
      this.clearKeyboardInputs();
    } else {
      this.lastNow = performance.now();
    }
  };

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.isMobileDevice = w < 768 || (navigator.maxTouchPoints > 0 && w < 1024);
    this.targetDpr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, this.isMobileDevice ? 1.25 : 1.75);
    this.adaptiveDpr = Math.min(this.adaptiveDpr, this.targetDpr);
    this.renderer.setPixelRatio(this.adaptiveDpr);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onWebGlError?.('WebGL context lost. Attempting to restore...');
  };

  private handleContextRestored = (): void => {
    this.callbacks.onWebGlError?.('');
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.paused || this.activePointerId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
    this.activePointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.camOrbitLastInput = this.elapsed;
    this.renderer.domElement.style.cursor = 'grabbing';
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.camOrbitLastInput = this.elapsed;

    const sensitivity = e.pointerType === 'touch' ? 0.0075 : 0.0055;
    if (this.vehicleMode === 'ironman') {
      // Rotate Iron Man directly with mouse drag so forward flight follows mouse aim
      this.physics.ironMan.heading -= dx * sensitivity;
      this.camYawOffset = 0;
    } else {
      this.camYawOffset -= dx * sensitivity;
    }
    const minPitch = this.cameraMode === 'isometric' ? -1.35 : -0.65;
    this.camPitchOffset = THREE.MathUtils.clamp(
      this.camPitchOffset + dy * sensitivity * 0.75,
      minPitch,
      0.92,
    );
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId) return;
    this.activePointerId = null;
    this.renderer.domElement.style.cursor = 'grab';
    try {
      if (this.renderer.domElement.hasPointerCapture(e.pointerId)) {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
  };

  private computeHeadlightsActive(): boolean {
    if (this.headlightMode === 'on') return true;
    if (this.headlightMode === 'off') return false;
    return (
      this.currentNightFactor > 0.22 ||
      this.environmentPreset === 'evening' ||
      this.environmentPreset === 'night' ||
      this.environmentPreset === 'rainy' ||
      this.environmentPreset === 'snowfall'
    );
  }

  private updateDayNightLighting(): void {
    const sunAngle = ((this.timeOfDay - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);
    const sunZ = 0.44;

    const dayAmount = THREE.MathUtils.smoothstep(sunY, -0.18, 0.28);
    const goldenAmount = Math.exp(-Math.pow((sunY - 0.12) / 0.22, 2));
    const nightFactor = 1 - dayAmount;
    this.currentNightFactor = nightFactor;

    const isSnow = this.environmentPreset === 'snowfall';
    const isRain = this.environmentPreset === 'rainy';
    const isSakura = this.environmentPreset === 'sakura';

    if (sunY >= -0.05) {
      _sunDir.set(sunX, Math.max(0.2, sunY), sunZ).normalize();
      _colorA.setHex(0xfff5e0).lerp(_colorB.setHex(0xff9c54), goldenAmount * 0.84);
      if (isSnow) _colorA.lerp(_colorB.setHex(0xdbeeff), 0.55);
      if (isRain) _colorA.lerp(_colorB.setHex(0x9cb4c9), 0.72);
      if (isSakura) _colorA.lerp(_colorB.setHex(0xffe7ee), 0.42);
      this.sunLight.color.copy(_colorA);
      const weatherSunMult = isRain ? 0.52 : isSnow ? 0.78 : 1.0;
      this.sunLight.intensity = (0.55 + dayAmount * 1.9) * weatherSunMult;
    } else {
      _sunDir.set(-sunX, Math.max(0.32, -sunY), -sunZ).normalize();
      this.sunLight.color.setHex(0x88b0ee);
      this.sunLight.intensity = 0.52;
    }

    const topDay = _colorA.setHex(isSakura ? 0x6ba6df : 0x3a82cc);
    const topGolden = _colorB.setHex(0x2f436e);
    const topColor = topDay
      .clone()
      .lerp(topGolden, goldenAmount * 0.72)
      .lerp(new THREE.Color(0x091121), nightFactor * 0.95);
    if (isSnow) topColor.lerp(new THREE.Color(0x9fb5cc), 0.65);
    if (isRain) topColor.lerp(new THREE.Color(0x3a4959), 0.78);

    const horDay = new THREE.Color(isSakura ? 0xf6dfe8 : 0xdad4c4);
    const horGolden = new THREE.Color(0xe8925c);
    const horNight = new THREE.Color(0x132033);
    const horizonColor = horDay
      .clone()
      .lerp(horGolden, goldenAmount * 0.88)
      .lerp(horNight, nightFactor * 0.93);
    if (isSnow) horizonColor.lerp(new THREE.Color(0xdbe7f2), 0.74);
    if (isRain) horizonColor.lerp(new THREE.Color(0x637382), 0.82);

    this.skyMat.uniforms.uTopColor.value.copy(topColor);
    this.skyMat.uniforms.uHorizonColor.value.copy(horizonColor);
    this.skyMat.uniforms.uSunDir.value.copy(_sunDir);
    this.skyMat.uniforms.uSunColor.value.copy(this.sunLight.color);
    this.skyMat.uniforms.uNightFactor.value = isRain || isSnow ? nightFactor * 0.35 : nightFactor;
    this.skyMat.uniforms.uCloudCover.value = isRain
      ? 0.85
      : isSnow
        ? 0.72
        : isSakura
          ? 0.34
          : this.environmentPreset === 'evening'
            ? 0.42
            : this.environmentPreset === 'night'
              ? 0.18
              : 0.3;

    this.fog.color.copy(horizonColor);
    this.fog.density =
      0.0045 +
      nightFactor * 0.0022 +
      (isSnow ? 0.0042 : 0) +
      (isRain ? 0.0052 : 0) +
      (isSakura ? 0.001 : 0);

    this.hemiLight.color.copy(topColor).lerp(new THREE.Color(0xffffff), 0.32 * dayAmount);
    this.hemiLight.groundColor
      .setHex(isSnow ? 0xb8c8d8 : isRain ? 0x344638 : 0x4f6840)
      .lerp(new THREE.Color(0x141d29), nightFactor * 0.85);
    this.hemiLight.intensity = 0.38 + dayAmount * 0.54;
    this.scene.environmentIntensity = (0.24 + dayAmount * 0.46) * (isRain ? 0.8 : 1.0);

    // Warm glowing barn windows, gooseneck floodlamps & Flex Billboard back-lit illumination at dusk/night
    const cozyGlow = Math.max(nightFactor, isRain ? 0.55 : isSnow ? 0.48 : 0);
    this.world.cabinWindowMat.emissiveIntensity = 0.14 + Math.pow(cozyGlow, 1.15) * 2.05;
    this.world.porchLanternMat.emissiveIntensity = 0.45 + cozyGlow * 3.4;
    const flexGlow = 0.18 + Math.pow(cozyGlow, 0.9) * 0.68;
    for (let i = 0; i < this.world.flexFrontMats.length; i++) {
      this.world.flexFrontMats[i].emissiveIntensity = flexGlow;
    }

    const headlightsOn = this.computeHeadlightsActive();
    const effectiveNight = Math.max(nightFactor, isRain ? 0.5 : isSnow ? 0.35 : 0);
    this.rapierCar.setLightsState(effectiveNight, headlightsOn);

    // Rainy-season lightning flash illumination across sky, fog & terrain
    if (this.thunderFlash > 0.01) {
      const bolt = this.thunderFlash * (0.65 + 0.35 * Math.sin(this.elapsed * 52.0));
      const flashAmt = Math.min(1, Math.max(0, bolt));
      _colorB.setHex(0xdbeafe);
      this.sunLight.color.lerp(_colorB, flashAmt * 0.85);
      this.sunLight.intensity += flashAmt * 3.4;
      this.hemiLight.intensity += flashAmt * 1.1;
      this.skyMat.uniforms.uHorizonColor.value.lerp(_colorB, flashAmt * 0.65);
      this.skyMat.uniforms.uTopColor.value.lerp(_colorB, flashAmt * 0.55);
      this.fog.color.lerp(_colorB, flashAmt * 0.6);
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    scale: number,
    life: number,
    hexColor: number,
  ): void {
    const slot = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    slot.active = true;
    slot.age = 0;
    slot.life = life;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.scale = scale;
    slot.color.setHex(hexColor);
  }

  private updateParticles(dt: number): void {
    this.particleEmitTimer += dt;

    // 1) Car trail dust, kicked-up dirt/grass clods under heavy wheelSlip & river splash spray
    const c = this.physics.car;
    if (
      this.vehicleMode === 'car' &&
      !c.isAirborne &&
      (c.surface === 'water'
        ? Math.abs(c.speed) > 1.5
        : c.isDrifting || c.wheelSlip > 0.26 || Math.abs(c.speed) > 9.5) &&
      this.particleEmitTimer > (c.wheelSlip > 0.35 ? 0.032 : 0.05)
    ) {
      this.particleEmitTimer = 0;
      const backX = Math.sin(c.heading) * 1.75;
      const backZ = Math.cos(c.heading) * 1.75;
      const sideX = Math.cos(c.heading) * 0.92;
      const sideZ = -Math.sin(c.heading) * 0.92;
      const isWater = c.surface === 'water';
      const isHardSlip = c.wheelSlip > 0.32;
      const col = isWater
        ? 0xd9f2f7
        : isHardSlip
          ? 0x5c432c
          : c.surface === 'trail'
            ? 0xb59c7c
            : 0x8ea371;
      for (const s of [-1, 1]) {
        this.spawnParticle(
          c.x + backX + sideX * s,
          c.y + 0.28,
          c.z + backZ + sideZ * s,
          (Math.random() - 0.5) * 2.0 + sideX * s * (isWater ? 2.4 : 0.55),
          (isWater ? 2.8 : isHardSlip ? 2.1 : 1.2) + Math.random() * 1.4,
          (Math.random() - 0.5) * 2.0 + sideZ * s * (isWater ? 2.4 : 0.55),
          isWater ? 0.58 : isHardSlip ? 0.42 : 0.48,
          0.62,
          col,
        );
      }
    }

    let updated = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      updated = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        _dummy.position.set(0, -60, 0);
        _dummy.scale.set(0.001, 0.001, 0.001);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 4.8 * dt;
      const t = p.age / p.life;
      const sc = p.scale * (1 - t * 0.78) * (0.55 + t * 0.95);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.age * 2.2, p.age * 1.7, 0);
      _dummy.scale.set(sc, sc, sc);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }

    if (updated) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateCamera(dt: number): void {
    const isIronMan = this.vehicleMode === 'ironman';
    const activeFly = this.physics.ironMan;
    const px = isIronMan ? activeFly.x : this.physics.car.x;
    const py = isIronMan ? activeFly.y : this.physics.car.y;
    const pz = isIronMan ? activeFly.z : this.physics.car.z;
    const heading = isIronMan ? activeFly.heading : this.physics.car.heading;
    const vx = isIronMan ? activeFly.vx : this.physics.car.vx;
    const vz = isIronMan ? activeFly.vz : this.physics.car.vz;
    const spd = Math.hypot(vx, vz);
    const fwdX = -Math.sin(heading);
    const fwdZ = -Math.cos(heading);

    // Gently recenter camera behind vehicle after 2.6s of driving without pointer drag
    if (this.activePointerId === null && spd > 2.5 && this.elapsed - this.camOrbitLastInput > 2.6) {
      this.camYawOffset = THREE.MathUtils.damp(this.camYawOffset, 0, 1.8, dt);
      this.camPitchOffset = THREE.MathUtils.damp(this.camPitchOffset, 0, 1.8, dt);
    }

    if (this.cameraMode === 'chase') {
      const dist = isIronMan
        ? 5.2 + Math.min(spd * 0.06, 1.8)
        : 10.6 + Math.min(spd * 0.1, 2.4);
      const baseHeight = isIronMan ? 2.0 : 4.8;
      const orbitYaw = heading + this.camYawOffset;
      const orbFwdX = -Math.sin(orbitYaw);
      const orbFwdZ = -Math.cos(orbitYaw);
      const horizDist = dist * Math.cos(this.camPitchOffset);
      const orbHeight = baseHeight + dist * Math.sin(this.camPitchOffset);
      _camTargetPos.set(px - orbFwdX * horizDist, py + orbHeight, pz - orbFwdZ * horizDist);
      const minGroundY = terrainHeightAt(_camTargetPos.x, _camTargetPos.z) + 1.0;
      if (_camTargetPos.y < minGroundY) _camTargetPos.y = minGroundY;

      const leadScale = Math.max(0, Math.cos(this.camYawOffset));
      _camLookTarget.set(
        px + fwdX * (isIronMan ? 3.8 : 6.5) * leadScale,
        py + (isIronMan ? 1.15 : 1.5),
        pz + fwdZ * (isIronMan ? 3.8 : 6.5) * leadScale,
      );
      this.camera.fov = THREE.MathUtils.damp(
        this.camera.fov,
        52 + Math.min(spd * (isIronMan ? 0.45 : 0.35), isIronMan ? 14 : 9),
        5,
        dt,
      );
    } else if (this.cameraMode === 'isometric') {
      const leadX = vx * 0.25;
      const leadZ = vz * 0.25;
      const baseElev = isIronMan ? 22 : 18;
      const elev = baseElev + this.camPitchOffset * 16;
      const isoRadius = 26.9;
      const isoAngle = Math.atan2(18, 20) + this.camYawOffset;
      _camTargetPos.set(
        px + Math.sin(isoAngle) * isoRadius + leadX,
        py + Math.max(0.8, elev),
        pz + Math.cos(isoAngle) * isoRadius + leadZ,
      );
      const minGroundY = terrainHeightAt(_camTargetPos.x, _camTargetPos.z) + 0.9;
      if (_camTargetPos.y < minGroundY) _camTargetPos.y = minGroundY;

      // Allow tilting upward in isometric mode to look up at the sky & flying models
      const lookUpOffset = Math.max(0, -0.35 - this.camPitchOffset) * 26;
      _camLookTarget.set(px + leadX * 0.5, py + 1.2 + lookUpOffset, pz + leadZ * 0.5);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 45, 5, dt);
    } else {
      // Cockpit / Hood view
      const eyeY = isIronMan ? 1.88 : 2.15;
      const eyeFwd = isIronMan ? 1.25 : 0.45;
      const lookYaw = heading + this.camYawOffset;
      const lookDirX = -Math.sin(lookYaw);
      const lookDirZ = -Math.cos(lookYaw);
      _camTargetPos.set(px + fwdX * eyeFwd, py + eyeY, pz + fwdZ * eyeFwd);
      _camLookTarget.set(
        px + lookDirX * 22,
        py + eyeY - (isIronMan ? 1.2 : 0.35) - Math.sin(this.camPitchOffset) * 14,
        pz + lookDirZ * 22,
      );
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 64, 6, dt);
    }

    this.camera.updateProjectionMatrix();
    const posLambda =
      this.cameraMode === 'cockpit'
        ? 24
        : this.vehicleMode === 'ironman'
          ? 16
          : 5.8;
    const lookLambda = this.vehicleMode === 'ironman' ? 18 : 8.5;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camTargetPos.x, posLambda, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camTargetPos.y, posLambda, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camTargetPos.z, posLambda, dt);

    this.camCurrentLook.x = THREE.MathUtils.damp(this.camCurrentLook.x, _camLookTarget.x, lookLambda, dt);
    this.camCurrentLook.y = THREE.MathUtils.damp(this.camCurrentLook.y, _camLookTarget.y, lookLambda, dt);
    this.camCurrentLook.z = THREE.MathUtils.damp(this.camCurrentLook.z, _camLookTarget.z, lookLambda, dt);
    this.camera.lookAt(this.camCurrentLook);
  }

  private performChunkCulling(): void {
    this.camera.updateMatrixWorld();
    _projScreenMat.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreenMat);

    const px =
      this.vehicleMode === 'ironman' ? this.physics.ironMan.x : this.physics.car.x;
    const pz =
      this.vehicleMode === 'ironman' ? this.physics.ironMan.z : this.physics.car.z;
    const maxDist = this.isMobileDevice ? 140 : 180;
    const maxDistSq = maxDist * maxDist;

    let visibleCount = 0;
    for (let i = 0; i < this.world.chunks.length; i++) {
      const ch = this.world.chunks[i];
      if (ch.isCore) {
        ch.group.visible = true;
        visibleCount++;
        continue;
      }
      const dx = ch.boundingSphere.center.x - px;
      const dz = ch.boundingSphere.center.z - pz;
      const visible = dx * dx + dz * dz < maxDistSq && _frustum.intersectsSphere(ch.boundingSphere);
      if (ch.group.visible !== visible) ch.group.visible = visible;
      if (visible) visibleCount++;
    }
    this.activeChunks = visibleCount;
  }

  private evaluateZones(): PortfolioZoneId {
    const isIronMan = this.vehicleMode === 'ironman';
    const px = isIronMan ? this.physics.ironMan.x : this.physics.car.x;
    const pz = isIronMan ? this.physics.ironMan.z : this.physics.car.z;
    const agl = isIronMan ? this.physics.ironMan.altitudeAboveGround : 0;

    let insideZone: PortfolioZoneId | null = null;
    let nearest: PortfolioZoneId = 'about';
    let bestDistSq = Infinity;

    for (let i = 0; i < WORLD_ZONES.length; i++) {
      const z = WORLD_ZONES[i];
      const dx = px - z.x;
      const dz = pz - z.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        nearest = z.id;
      }
      // Trigger zone details when driving near the cabin OR hovering/landing nearby
      const triggerRadius = isIronMan ? z.radius + 5.5 : z.radius + 3.5;
      if (dSq < triggerRadius * triggerRadius && agl < 14) {
        insideZone = z.id;
      }
    }

    this.activeZone = insideZone;
    return nearest;
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    if (this.tabHidden) {
      this.scheduleNextFrame();
      return;
    }
    const now = performance.now();
    const rawDt = Math.min((now - this.lastNow) / 1000, 0.05);
    this.lastNow = now;
    this.elapsed += rawDt;

    this.fpsAccum += rawDt;
    this.fpsSamples += 1;
    if (this.fpsAccum >= 0.4) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsSamples = 0;
    }

    if (!this.paused && !this.isSoftwareGl) {
      this.dprCheckAccum += rawDt;
      if (this.dprCheckAccum >= 1.2) {
        this.dprCheckAccum = 0;
        const minDpr = this.isMobileDevice ? 0.8 : 1.0;
        if (this.currentFps < 46 && this.adaptiveDpr > minDpr) {
          this.adaptiveDpr = Math.max(minDpr, Number((this.adaptiveDpr - 0.15).toFixed(2)));
          this.renderer.setPixelRatio(this.adaptiveDpr);
        } else if (this.currentFps >= 57 && this.adaptiveDpr < this.targetDpr) {
          this.adaptiveDpr = Math.min(this.targetDpr, Number((this.adaptiveDpr + 0.1).toFixed(2)));
          this.renderer.setPixelRatio(this.adaptiveDpr);
        }
      }
    }

    if (!this.paused) {
      if (this.hornPulseTimer > 0) this.hornPulseTimer = Math.max(0, this.hornPulseTimer - rawDt);
      const weatherGrip =
        this.environmentPreset === 'snowfall'
          ? 0.78
          : this.environmentPreset === 'rainy'
            ? 0.88
            : 1.0;

      this.physicsAccum = Math.min(this.physicsAccum + rawDt, 0.08);
      const fixedStep = 1 / 60;
      while (this.physicsAccum >= fixedStep) {
        if (this.rapierCar.ready) {
          this.rapierCar.step(fixedStep, this.keys, this.vehicleMode === 'car', this.physics.car);
        } else {
          this.physics.stepCar(fixedStep, this.keys, this.vehicleMode === 'car', weatherGrip);
        }
        this.physics.stepDynamicProps(fixedStep);
        this.physicsAccum -= fixedStep;
      }

      // Step Iron Man at display frame rate (rawDt) for butter-smooth, zero-jitter flight
      this.physics.stepIronMan(
        Math.min(rawDt, 0.05),
        this.keys,
        this.vehicleMode === 'ironman',
        this.elapsed,
      );
    }

    if (this.autoCycleTime && !this.paused) {
      this.timeOfDay = (this.timeOfDay + rawDt * 0.45) % 24;
    }

    // Rainy-season realistic lightning & delayed thunderclap
    if (this.environmentPreset === 'rainy' && !this.paused) {
      this.thunderTimer -= rawDt;
      if (this.thunderTimer <= 0) {
        this.thunderFlash = 1.0;
        this.thunderSoundDelay = 0.14 + Math.random() * 0.28;
        this.pendingThunderIntensity = 0.8 + Math.random() * 0.45;
        this.thunderTimer = 5.5 + Math.random() * 6.5;
      }
      if (this.thunderSoundDelay >= 0) {
        this.thunderSoundDelay -= rawDt;
        if (this.thunderSoundDelay <= 0) {
          this.thunderSoundDelay = -1;
          this.audio.playThunder(this.pendingThunderIntensity);
        }
      }
    }
    if (this.thunderFlash > 0) {
      this.thunderFlash = Math.max(0, this.thunderFlash - rawDt * 3.0);
    }

    this.updateDayNightLighting();

    // Sync Iron Man Visual Rig
    const im = this.physics.ironMan;
    this.ironManRig.root.position.set(im.x, im.y, im.z);
    this.ironManRig.root.rotation.set(0, im.heading, 0);
    this.ironManRig.bodyGroup.rotation.set(im.pitch, 0, im.roll);
    this.ironManRig.updateVisuals(
      rawDt,
      im.speed,
      this.vehicleMode === 'ironman' && this.keys.boost,
      im.isLanded,
      this.elapsed,
      im.vx,
      im.vy,
      im.vz,
      this.vehicleMode === 'ironman' &&
        (this.keys.forward ||
          this.keys.backward ||
          this.keys.ascend ||
          Math.abs(this.keys.analogThrottle) > 0.08 ||
          Math.abs(this.keys.analogVertical) > 0.08),
    );

    const c = this.physics.car;
    const isIronMan = this.vehicleMode === 'ironman';
    const activeX = isIronMan ? im.x : c.x;
    const activeY = isIronMan ? im.y : c.y;
    const activeZ = isIronMan ? im.z : c.z;
    const activeHeading = isIronMan ? im.heading : c.heading;

    // Acoustic noise radius based on vehicle speed, boost, and horn bursts!
    const vehicleNoiseRadius = isIronMan
      ? 12 + im.speed * 0.7
      : 10 + Math.min(Math.abs(c.speed) * 0.85, 16) + (c.isBoosting ? 7 : 0);

    // Update Living Forest Wildlife, Birds, 3D Grass, Weather & Fireflies
    this.world.updateLivingWorld(
      rawDt,
      this.elapsed,
      this.currentNightFactor,
      activeX,
      activeY,
      activeZ,
      activeHeading,
      vehicleNoiseRadius,
      this.hornPulseTimer > 0,
      this.thunderFlash,
    );

    // Update dynamic fading skid marks & real-time terrain-deforming wheel ruts
    if (!this.paused) {
      this.tireTracks.update(
        this.elapsed,
        c,
        this.environmentPreset === 'snowfall',
        this.environmentPreset === 'rainy',
        this.world.deformTerrainAt,
      );
    }

    // Animate & refresh live 3D Ground Navigation Route Path
    this.routeGuide.updateAnimation(this.elapsed);
    if (this.activeRouteZone) {
      this.routeRefreshTimer += rawDt;
      if (this.routeRefreshTimer >= 0.18) {
        this.routeRefreshTimer = 0;
        this.routeDistanceM = this.routeGuide.updatePath(activeX, activeZ, this.activeRouteZone);
        if (this.activeZone === this.activeRouteZone) {
          // Arrived at the target cabin! Clear the route ribbon cleanly
          this.setNavigationRoute(null);
        }
      }
    }

    // Follow active vehicle with crisp directional shadow frustum & sky dome
    this.sunLight.position.set(
      activeX + _sunDir.x * 68,
      _sunDir.y * 68,
      activeZ + _sunDir.z * 68,
    );
    this.sunLight.target.position.set(activeX, 0, activeZ);
    this.sunLight.target.updateMatrixWorld();
    this.skyMesh.position.set(activeX, 0, activeZ);
    this.skyMat.uniforms.uTime.value = this.elapsed;

    // Update Procedural Audio & Particles
    this.audio.update(
      this.vehicleMode,
      isIronMan ? im.speed : Math.abs(c.speed),
      0,
      c.isBoosting,
      c.isDrifting,
      c.surface === 'water',
    );
    this.updateParticles(rawDt);

    // Smooth camera & spatial chunk frustum culling
    this.updateCamera(rawDt);
    this.performChunkCulling();

    this.renderer.render(this.scene, this.camera);

    // Push throttled telemetry snapshot (~5.5 Hz to keep React UI overhead minimal)
    this.telemetryTimer += rawDt;
    if (this.telemetryTimer >= 0.18) {
      this.telemetryTimer = 0;
      const nearestDistrict = this.evaluateZones();
      const speedRaw = isIronMan ? im.speed * 4.5 : Math.abs(c.speed) * 3.8;
      this.callbacks.onTelemetry({
        vehicleMode: this.vehicleMode,
        speedKmh: Math.round(speedRaw),
        altitudeM: Math.round(isIronMan ? im.altitudeAboveGround : 0),
        rotorRpmPct: 0,
        boostEnergy: c.boostEnergy,
        surfaceType: isIronMan && !im.isLanded ? 'air' : c.surface,
        isDrifting: c.isDrifting,
        isAirborne: isIronMan ? !im.isLanded : c.isAirborne,
        activeZone: this.activeZone,
        nearestDistrict,
        activeRouteZone: this.activeRouteZone,
        routeDistanceM: this.routeDistanceM,
        environmentPreset: this.environmentPreset,
        headlightMode: this.headlightMode,
        headlightsActive: this.computeHeadlightsActive(),
        timeOfDay: this.timeOfDay,
        fps: this.currentFps,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        activeChunks: this.activeChunks,
        totalChunks: this.world.chunks.length,
        playerX: activeX,
        playerZ: activeZ,
        playerHeading: activeHeading,
      });
    }

    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointercancel', this.handlePointerUp);

    this.audio.dispose();
    this.ironManRig.dispose();
    this.routeGuide.dispose();
    this.tireTracks.dispose();
    this.world.dispose();
    this.textures.dispose();
    this.skyMat.dispose();
    this.skyMesh.geometry.dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.envTexture?.dispose();
    this.renderer.dispose();
  }
}
