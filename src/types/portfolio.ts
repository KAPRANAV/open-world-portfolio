export type PortfolioZoneId =
  | 'about'
  | 'projects'
  | 'skills'
  | 'experience'
  | 'contact';

export type VehicleMode = 'car' | 'ironman';

export type CameraMode = 'chase' | 'isometric' | 'cockpit';

export type EnvironmentPreset =
  | 'day'
  | 'evening'
  | 'night'
  | 'snowfall'
  | 'rainy'
  | 'sakura';

export type HeadlightMode = 'auto' | 'on' | 'off';

export interface ZoneDefinition {
  id: PortfolioZoneId;
  name: string;
  shortLabel: string;
  cabinTitle: string;
  subtitle: string;
  x: number;
  z: number;
  radius: number;
  accentHex: string;
  accentNum: number;
  spawnX: number;
  spawnZ: number;
  spawnHeading: number;
}

export interface ProjectCaseStudy {
  id: string;
  index: string;
  title: string;
  category: string;
  year: string;
  summary: string;
  impactMetric: string;
  impactContext: string;
  architecture: string;
  stack: string[];
  accentColor: string;
  liveUrl: string;
  repoUrl: string;
}

export interface SkillGroup {
  id: string;
  title: string;
  summary: string;
  items: { name: string; detail: string }[];
}

export interface OptimizationTechnique {
  id: string;
  title: string;
  category: string;
  impact: string;
  description: string;
  mobileBenefit: string;
}

export interface ExperienceMilestone {
  id: string;
  period: string;
  role: string;
  company: string;
  location: string;
  summary: string;
  highlights: string[];
}

export interface TelemetrySnapshot {
  vehicleMode: VehicleMode;
  speedKmh: number;
  altitudeM: number;
  rotorRpmPct: number;
  boostEnergy: number;
  surfaceType: 'trail' | 'bridge' | 'water' | 'grass' | 'air';
  isDrifting: boolean;
  isAirborne: boolean;
  activeZone: PortfolioZoneId | null;
  nearestDistrict: PortfolioZoneId;
  activeRouteZone: PortfolioZoneId | null;
  routeDistanceM: number;
  environmentPreset: EnvironmentPreset;
  headlightMode: HeadlightMode;
  headlightsActive: boolean;
  timeOfDay: number; // 0..24
  fps: number;
  drawCalls: number;
  triangles: number;
  activeChunks: number;
  totalChunks: number;
  playerX: number;
  playerZ: number;
  playerHeading: number;
}

export interface MobileControlInput {
  throttle: number; // -1..1
  steer: number; // -1..1
  vertical: number; // -1..1 for helicopter collective
  boost: boolean;
  handbrake: boolean;
}
