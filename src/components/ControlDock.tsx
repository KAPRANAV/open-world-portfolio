import React from 'react';
import {
  Camera,
  Car,
  ChevronLeft,
  CloudRain,
  Flower2,
  Gamepad2,
  Lightbulb,
  Map as MapIcon,
  Moon,
  Navigation,
  Pause,
  Plane,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Snowflake,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { WORLD_ZONES } from '../data/portfolioData';
import {
  CameraMode,
  EnvironmentPreset,
  PortfolioZoneId,
  TelemetrySnapshot,
  VehicleMode,
} from '../types/portfolio';

interface ControlDockProps {
  telemetry: TelemetrySnapshot;
  dockExpanded: boolean;
  onToggleDock: () => void;
  vehicleMode: VehicleMode;
  onVehicleModeChange: (mode: VehicleMode) => void;
  cameraMode: CameraMode;
  onCameraChange: (mode: CameraMode) => void;
  autoCycle: boolean;
  onToggleAutoCycle: () => void;
  onEnvironmentPreset: (preset: EnvironmentPreset) => void;
  onTimeScrub: (hours: number) => void;
  onSelectRoute: (zoneId: PortfolioZoneId | null) => void;
  onOpenZone: (zoneId: PortfolioZoneId) => void;
  onOpenMap: () => void;
  onCycleHeadlights: () => void;
  onResetWorld: () => void;
  onHonk: () => void;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  touchControlsVisible: boolean;
  onToggleTouchControls: () => void;
}

const ENVIRONMENT_OPTIONS: {
  id: EnvironmentPreset;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'day', label: 'Day', Icon: Sun },
  { id: 'evening', label: 'Evening', Icon: Sunset },
  { id: 'night', label: 'Night', Icon: Moon },
  { id: 'snowfall', label: 'Snow', Icon: Snowflake },
  { id: 'rainy', label: 'Rain', Icon: CloudRain },
  { id: 'sakura', label: 'Sakura', Icon: Flower2 },
];

function formatClock(hours: number): string {
  const normalized = ((hours % 24) + 24) % 24;
  const h = Math.floor(normalized);
  const m = Math.floor((normalized - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const ControlDock: React.FC<ControlDockProps> = ({
  telemetry,
  dockExpanded,
  onToggleDock,
  vehicleMode,
  onVehicleModeChange,
  cameraMode,
  onCameraChange,
  autoCycle,
  onToggleAutoCycle,
  onEnvironmentPreset,
  onTimeScrub,
  onSelectRoute,
  onOpenZone,
  onOpenMap,
  onCycleHeadlights,
  onResetWorld,
  onHonk,
  audioEnabled,
  onToggleAudio,
  touchControlsVisible,
  onToggleTouchControls,
}) => {
  const activeZoneDef = telemetry.activeZone
    ? WORLD_ZONES.find((z) => z.id === telemetry.activeZone)
    : null;

  const headlightLabel =
    telemetry.headlightMode === 'auto'
      ? 'Auto'
      : telemetry.headlightMode === 'on'
        ? 'On'
        : 'Off';

  return (
    <>
      {/* Contextual Cabin Arrival Prompt — appears when visiting any portfolio cabin */}
      {activeZoneDef && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
          <button
            type="button"
            onClick={() => onOpenZone(activeZoneDef.id)}
            className="flex items-center gap-3 px-4 py-2.5 rounded-lg bg-[#181615]/95 border border-[#d97706] text-[#fffaf2] text-sm font-semibold shadow-lg hover:bg-[#24201e] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Open {activeZoneDef.name}</span>
            {!touchControlsVisible && (
              <span className="hidden [@media(hover:hover)_and_(pointer:fine)]:inline-block text-xs font-mono text-[#fdba74] border border-[#d97706]/55 px-1.5 py-0.5 rounded">
                Press E
              </span>
            )}
          </button>
        </div>
      )}

      {/* Unified Collapsible Left-Side Dock */}
      <div className="fixed left-4 top-1/2 -translate-y-1/2 z-20 flex flex-row items-center pointer-events-none">
        <div
          className={`pointer-events-auto rounded-xl bg-[#181615]/94 border border-white/12 shadow-2xl transition-all duration-200 overflow-y-auto max-h-[calc(100vh-7rem)] ${
            dockExpanded
              ? 'w-[min(320px,78vw)] opacity-100 p-3.5'
              : 'w-0 opacity-0 p-0 border-0 overflow-hidden'
          }`}
        >
          <div className="flex flex-col gap-3 min-w-[260px]">
            {/* Section 1: Vehicle Switch (4x4 SUV / Helicopter) + 5 Ground-Route Destinations + Utilities */}
            <div className="flex flex-col gap-2.5">
              {/* Realistic Vehicle Selector */}
              <div className="flex items-center gap-1 bg-white/6 p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => onVehicleModeChange('car')}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    vehicleMode === 'car'
                      ? 'bg-[#d97706] text-white'
                      : 'text-[#d6cec4] hover:text-white'
                  }`}
                >
                  <Car className="w-3.5 h-3.5" />
                  <span>4x4 Car</span>
                </button>
                <button
                  type="button"
                  onClick={() => onVehicleModeChange('ironman')}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    vehicleMode === 'ironman'
                      ? 'bg-[#d97706] text-white'
                      : 'text-[#d6cec4] hover:text-white'
                  }`}
                >
                  <span>Iron Man</span>
                </button>
              </div>

              {/* 5 Forest Portfolio Cabins Ground-Route Selector (Never Teleports) */}
              <div className="flex flex-wrap items-center gap-1 bg-white/5 p-1 rounded-lg">
                <Navigation className="w-3.5 h-3.5 text-[#f59e0b] ml-1.5 mr-0.5 shrink-0" aria-hidden="true" />
                {WORLD_ZONES.map((z) => {
                  const isRouted = telemetry.activeRouteZone === z.id;
                  const isNear = telemetry.nearestDistrict === z.id;
                  return (
                    <button
                      key={z.id}
                      type="button"
                      title={isRouted ? `Clear ground path to ${z.name}` : `Show ground path to ${z.name}`}
                      onClick={() => onSelectRoute(isRouted ? null : z.id)}
                      className={`px-2 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        isRouted
                          ? 'bg-[#d97706] text-white'
                          : isNear
                            ? 'bg-[#e7e0d6] text-[#181615]'
                            : 'text-[#d6cec4] hover:text-white hover:bg-white/8'
                      }`}
                    >
                      {z.shortLabel}
                    </button>
                  );
                })}
              </div>

              {/* Utility Controls */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenMap}
                  title="Open Forest Valley Map (M)"
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white/8 hover:bg-white/14 text-xs font-medium text-[#fffaf2] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <MapIcon className="w-3.5 h-3.5 text-[#f59e0b]" />
                  <span>Map</span>
                </button>

                {vehicleMode === 'car' && (
                  <>
                    <button
                      type="button"
                      onClick={onCycleHeadlights}
                      title={`Car headlights: ${headlightLabel} (Press L to cycle)`}
                      className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        telemetry.headlightsActive
                          ? 'bg-[#d97706] text-white'
                          : 'bg-white/6 hover:bg-white/12 text-[#e7e0d6]'
                      }`}
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      <span>Lights: {headlightLabel}</span>
                    </button>

                    <button
                      type="button"
                      onClick={onHonk}
                      title="Honk horn (F) — alerts nearby wildlife"
                      className="px-2.5 py-1.5 rounded-md bg-white/6 hover:bg-white/12 text-xs font-medium text-[#e7e0d6] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Horn
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={onResetWorld}
                  title="Reset vehicles (R)"
                  className="p-1.5 rounded-md bg-white/6 hover:bg-white/12 text-[#e7e0d6] transition-colors cursor-pointer"
                  aria-label="Reset vehicles"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={onToggleAudio}
                  title={audioEnabled ? 'Mute sound' : 'Enable procedural engine & rotor sound'}
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    audioEnabled
                      ? 'bg-[#d97706] text-white'
                      : 'bg-white/6 hover:bg-white/12 text-[#e7e0d6]'
                  }`}
                  aria-label={audioEnabled ? 'Mute audio' : 'Enable audio'}
                >
                  {audioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={onToggleTouchControls}
                  title="Toggle mobile touch controls"
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    touchControlsVisible
                      ? 'bg-[#d97706] text-white'
                      : 'bg-white/6 hover:bg-white/12 text-[#e7e0d6]'
                  }`}
                  aria-label="Toggle touch controls"
                >
                  <Gamepad2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="h-px bg-white/8 w-full" />

            {/* Section 2: 6 World Environment & Weather Modes + Time Slider + Camera + Controls Legend */}
            <div className="flex flex-col gap-2.5">
              {/* 6 Environment Presets (Day, Evening, Night, Snow, Rain, Sakura) */}
              <div className="grid grid-cols-3 gap-1 bg-white/5 p-1 rounded-lg">
                {ENVIRONMENT_OPTIONS.map(({ id, label, Icon }) => {
                  const active = telemetry.environmentPreset === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onEnvironmentPreset(id)}
                      title={`${label} environment`}
                      className={`flex items-center justify-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#d97706] text-white'
                          : 'text-[#d6cec4] hover:text-white hover:bg-white/10'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2">
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={0.1}
                  value={telemetry.timeOfDay}
                  onChange={(e) => onTimeScrub(parseFloat(e.target.value))}
                  aria-label="Time of day"
                  className="velodrive-slider flex-1 min-w-0"
                />

                <span className="font-mono tabular-nums text-xs text-[#d6cec4] w-10 text-right">
                  {formatClock(telemetry.timeOfDay)}
                </span>

                <button
                  type="button"
                  onClick={onToggleAutoCycle}
                  className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    autoCycle
                      ? 'bg-[#d97706] text-white'
                      : 'bg-white/6 hover:bg-white/12 text-[#d6cec4]'
                  }`}
                >
                  {autoCycle ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>Cycle</span>
                </button>
              </div>

              {/* Camera Angle Selector */}
              <div className="flex items-center gap-1 bg-white/5 p-0.5 rounded-lg">
                <Camera className="w-3.5 h-3.5 text-[#a89f95] ml-1.5 mr-0.5 shrink-0" />
                {(['chase', 'isometric', 'cockpit'] as CameraMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onCameraChange(mode)}
                    className={`flex-1 px-2 py-1 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer whitespace-nowrap ${
                      cameraMode === mode
                        ? 'bg-[#e7e0d6] text-[#181615]'
                        : 'text-[#d6cec4] hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              {/* Context-Aware Controls Legend */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#a89f95]">
                {vehicleMode === 'car' ? (
                  <>
                    <span>WASD Drive</span>
                    <span aria-hidden="true">·</span>
                    <span>Space Drift</span>
                    <span aria-hidden="true">·</span>
                    <span>L Lights</span>
                    <span aria-hidden="true">·</span>
                    <span>F Horn</span>
                    <span aria-hidden="true">·</span>
                    <span>V Iron Man</span>
                  </>
                ) : (
                  <>
                    <span>WASD Fly</span>
                    <span aria-hidden="true">·</span>
                    <span>Space Up</span>
                    <span aria-hidden="true">·</span>
                    <span>Shift Down</span>
                    <span aria-hidden="true">·</span>
                    <span>V Car</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Collapse / Expand Tab */}
        <button
          type="button"
          onClick={onToggleDock}
          aria-expanded={dockExpanded}
          aria-label={dockExpanded ? 'Hide Controls' : 'Show Controls'}
          className={`pointer-events-auto flex items-center gap-2 pl-1.5 pr-3 py-1.5 bg-[#181615]/92 border border-white/14 text-xs font-semibold text-[#fffaf2] hover:bg-[#24201e] transition-colors cursor-pointer whitespace-nowrap shadow-lg ${
            dockExpanded ? 'rounded-r-full border-l-0' : 'rounded-full'
          }`}
        >
          <span className="w-7 h-7 rounded-full bg-[#d97706] text-white flex items-center justify-center shrink-0 shadow-sm">
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </span>
          <span>Controls</span>
          {dockExpanded && <ChevronLeft className="w-3.5 h-3.5 text-[#a89f95]" />}
        </button>
      </div>
    </>
  );
};
