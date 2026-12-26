import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  Car,
  CloudRain,
  Flower2,
  Gamepad2,
  Lightbulb,
  Map as MapIcon,
  Menu,
  Moon,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  Snowflake,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { WORLD_ZONES } from '../data/portfolioData';
import {
  CameraMode,
  EnvironmentPreset,
  PortfolioZoneId,
  TelemetrySnapshot,
  VehicleMode,
} from '../types/portfolio';

interface WorldHudProps {
  telemetry: TelemetrySnapshot;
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
  onOpenPortfolio: () => void;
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

const CAMERA_ORDER: CameraMode[] = ['chase', 'isometric', 'cockpit'];

function formatClock(hours: number): string {
  const normalized = ((hours % 24) + 24) % 24;
  const h = Math.floor(normalized);
  const m = Math.floor((normalized - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const WorldHud: React.FC<WorldHudProps> = React.memo(({
  telemetry,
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
  onOpenPortfolio,
  onCycleHeadlights,
  onResetWorld,
  onHonk,
  audioEnabled,
  onToggleAudio,
  touchControlsVisible,
  onToggleTouchControls,
}) => {
  const [seasonsOpen, setSeasonsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const hudRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (hudRef.current && !hudRef.current.contains(e.target as Node)) {
        setSeasonsOpen(false);
        setMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const activeRouteMeta = telemetry.activeRouteZone
    ? WORLD_ZONES.find((z) => z.id === telemetry.activeRouteZone) ?? null
    : null;

  const activeZoneDef = telemetry.activeZone
    ? WORLD_ZONES.find((z) => z.id === telemetry.activeZone) ?? null
    : null;

  const currentSeason =
    ENVIRONMENT_OPTIONS.find((opt) => opt.id === telemetry.environmentPreset) ??
    ENVIRONMENT_OPTIONS[0];
  const SeasonIcon = currentSeason.Icon;

  const headlightLabel =
    telemetry.headlightMode === 'auto'
      ? 'Auto'
      : telemetry.headlightMode === 'on'
        ? 'On'
        : 'Off';

  const handleCycleCamera = () => {
    const idx = CAMERA_ORDER.indexOf(cameraMode);
    const next = CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
    onCameraChange(next);
  };

  const handleToggleVehicle = () => {
    onVehicleModeChange(vehicleMode === 'car' ? 'ironman' : 'car');
  };

  return (
    <>
      {/* Top Bar: Active Route (left) + Seasons, Map, Camera, Vehicle Switch, Portfolio, Menu (right) */}
      <header
        ref={hudRef}
        className="fixed top-4 inset-x-4 sm:inset-x-6 z-20 flex items-center justify-end gap-3 pointer-events-none"
      >
        {activeRouteMeta && (
          <div className="pointer-events-auto mr-auto flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#181615]/92 border border-white/12 text-xs font-medium text-[#fbbf24] whitespace-nowrap shadow-lg">
            <Navigation className="w-3.5 h-3.5" />
            <span>
              {activeRouteMeta.shortLabel} ({telemetry.routeDistanceM}m)
            </span>
            <button
              type="button"
              onClick={() => onSelectRoute(null)}
              title="Clear navigation path"
              aria-label="Clear navigation path"
              className="p-0.5 rounded hover:bg-white/12 text-[#d6cec4] hover:text-white cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        <div className="pointer-events-auto relative flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* 1. Seasons Icon Button (Left of Map) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setSeasonsOpen((prev) => !prev);
              }}
              title={`Season / Weather: ${currentSeason.label}`}
              aria-label="Change season or weather"
              aria-expanded={seasonsOpen}
              className={`flex items-center justify-center w-9 h-9 rounded-lg border transition-colors cursor-pointer ${
                seasonsOpen
                  ? 'bg-[#d97706] border-[#f59e0b] text-white'
                  : 'bg-[#181615]/92 hover:bg-[#24201e] border-white/14 text-[#fbbf24]'
              }`}
            >
              <SeasonIcon className="w-4 h-4" />
            </button>

            {seasonsOpen && (
              <div className="absolute right-0 mt-2 w-48 rounded-xl bg-[#181615]/96 border border-white/14 p-2 shadow-2xl backdrop-blur-md">
                <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#9b9186]">
                  Seasons &amp; Sky
                </div>
                <div className="grid grid-cols-2 gap-1 mt-1">
                  {ENVIRONMENT_OPTIONS.map(({ id, label, Icon }) => {
                    const active = telemetry.environmentPreset === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          onEnvironmentPreset(id);
                          setSeasonsOpen(false);
                        }}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#d97706] text-white'
                            : 'text-[#d6cec4] hover:text-white hover:bg-white/10'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 2. Map Button */}
          <button
            type="button"
            onClick={() => {
              setSeasonsOpen(false);
              setMenuOpen(false);
              onOpenMap();
            }}
            title="Open World Map (M)"
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#181615]/92 hover:bg-[#24201e] border border-white/14 text-xs sm:text-sm font-semibold text-[#fffaf2] transition-colors cursor-pointer whitespace-nowrap"
          >
            <MapIcon className="w-4 h-4 text-[#f59e0b]" />
            <span className="hidden sm:inline">Map</span>
          </button>

          {/* 3. Camera Change Icon Button */}
          <button
            type="button"
            onClick={handleCycleCamera}
            title={`Camera: ${cameraMode} (click to switch)`}
            aria-label={`Switch camera mode (current: ${cameraMode})`}
            className="flex items-center gap-1.5 px-2.5 h-9 rounded-lg bg-[#181615]/92 hover:bg-[#24201e] border border-white/14 text-xs font-medium text-[#e7dfd5] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Camera className="w-4 h-4 text-[#f59e0b]" />
            <span className="hidden md:inline capitalize">{cameraMode}</span>
          </button>

          {/* 4. Car / Iron Man Switch Icon Button */}
          <button
            type="button"
            onClick={handleToggleVehicle}
            title={
              vehicleMode === 'car'
                ? 'Switch to Iron Man (V)'
                : 'Switch to 4x4 Car (V)'
            }
            aria-label={
              vehicleMode === 'car' ? 'Switch to Iron Man' : 'Switch to 4x4 Car'
            }
            className="flex items-center gap-1.5 px-2.5 h-9 rounded-lg bg-[#181615]/92 hover:bg-[#24201e] border border-white/14 text-xs font-semibold text-[#fffaf2] transition-colors cursor-pointer whitespace-nowrap"
          >
            {vehicleMode === 'car' ? (
              <>
                <Car className="w-4 h-4 text-[#f59e0b]" />
                <span className="hidden md:inline">Car</span>
              </>
            ) : (
              <>
                <Zap className="w-4 h-4 text-[#fbbf24]" />
                <span className="hidden md:inline">Iron Man</span>
              </>
            )}
          </button>

          {/* 5. Portfolio Button */}
          <button
            type="button"
            onClick={() => {
              setSeasonsOpen(false);
              setMenuOpen(false);
              onOpenPortfolio();
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#d97706] hover:bg-[#b45309] text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shadow-md"
          >
            <BookOpen className="w-4 h-4" />
            <span>Portfolio</span>
          </button>

          {/* 6. Three-Lines Menu Icon Button (Right of Portfolio) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setSeasonsOpen(false);
                setMenuOpen((prev) => !prev);
              }}
              title="World options & controls"
              aria-label="Open world options menu"
              aria-expanded={menuOpen}
              className={`flex items-center justify-center w-9 h-9 rounded-lg border transition-colors cursor-pointer ${
                menuOpen
                  ? 'bg-[#d97706] border-[#f59e0b] text-white'
                  : 'bg-[#181615]/92 hover:bg-[#24201e] border-white/14 text-[#fffaf2]'
              }`}
            >
              <Menu className="w-4 h-4" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-2 w-[min(300px,84vw)] rounded-xl bg-[#181615]/96 border border-white/14 p-3.5 shadow-2xl backdrop-blur-md space-y-3.5">
                {/* Live Telemetry Summary */}
                <div className="flex items-center justify-between text-xs pb-2 border-b border-white/10">
                  <span className="font-semibold text-[#fffaf2]">
                    {vehicleMode === 'car' ? '4x4 Off-Roader' : 'Iron Man Suit'}
                  </span>
                  <span className="font-mono tabular-nums text-[#fbbf24]">
                    {telemetry.speedKmh} km/h
                    {vehicleMode === 'ironman' ? ` · ${telemetry.altitudeM}m` : ''}
                  </span>
                </div>

                {/* Ground-Route Destinations */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9b9186]">
                    Navigate to Cabin
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {WORLD_ZONES.map((z) => {
                      const isRouted = telemetry.activeRouteZone === z.id;
                      const isNear = telemetry.nearestDistrict === z.id;
                      return (
                        <button
                          key={z.id}
                          type="button"
                          onClick={() => onSelectRoute(isRouted ? null : z.id)}
                          className={`px-2 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                            isRouted
                              ? 'bg-[#d97706] text-white'
                              : isNear
                                ? 'bg-[#e7e0d6] text-[#181615]'
                                : 'bg-white/6 text-[#d6cec4] hover:text-white hover:bg-white/12'
                          }`}
                        >
                          {z.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Time of Day Scrubber */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-[#9b9186]">
                    <span className="font-semibold uppercase tracking-wider">Time of Day</span>
                    <span className="font-mono tabular-nums text-[#e7dfd5]">
                      {formatClock(telemetry.timeOfDay)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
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
                    <button
                      type="button"
                      onClick={onToggleAutoCycle}
                      className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        autoCycle
                          ? 'bg-[#d97706] text-white'
                          : 'bg-white/8 hover:bg-white/14 text-[#d6cec4]'
                      }`}
                    >
                      {autoCycle ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                      <span>Cycle</span>
                    </button>
                  </div>
                </div>

                {/* Camera Selector */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9b9186]">
                    Camera Angle
                  </div>
                  <div className="flex items-center gap-1 bg-white/5 p-1 rounded-lg">
                    {CAMERA_ORDER.map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onCameraChange(mode)}
                        className={`flex-1 px-2 py-1 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                          cameraMode === mode
                            ? 'bg-[#e7e0d6] text-[#181615]'
                            : 'text-[#d6cec4] hover:text-white'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Utilities: Lights, Horn, Reset, Audio, Touch */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/10">
                  {vehicleMode === 'car' && (
                    <>
                      <button
                        type="button"
                        onClick={onCycleHeadlights}
                        title="Cycle headlights (L)"
                        className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                          telemetry.headlightsActive
                            ? 'bg-[#d97706] text-white'
                            : 'bg-white/8 hover:bg-white/14 text-[#e7e0d6]'
                        }`}
                      >
                        <Lightbulb className="w-3.5 h-3.5" />
                        <span>{headlightLabel}</span>
                      </button>

                      <button
                        type="button"
                        onClick={onHonk}
                        title="Honk horn (F)"
                        className="px-2.5 py-1.5 rounded-md bg-white/8 hover:bg-white/14 text-xs font-medium text-[#e7e0d6] transition-colors cursor-pointer"
                      >
                        Horn
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={onResetWorld}
                    title="Reset position (R)"
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white/8 hover:bg-white/14 text-xs font-medium text-[#e7e0d6] transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleAudio}
                    title={audioEnabled ? 'Mute sound' : 'Enable sound'}
                    className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                      audioEnabled
                        ? 'bg-[#d97706] text-white'
                        : 'bg-white/8 hover:bg-white/14 text-[#e7e0d6]'
                    }`}
                    aria-label={audioEnabled ? 'Mute audio' : 'Enable audio'}
                  >
                    {audioEnabled ? (
                      <Volume2 className="w-3.5 h-3.5" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onToggleTouchControls}
                    title="Toggle on-screen touch controls"
                    className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                      touchControlsVisible
                        ? 'bg-[#d97706] text-white'
                        : 'bg-white/8 hover:bg-white/14 text-[#e7e0d6]'
                    }`}
                    aria-label="Toggle touch controls"
                  >
                    <Gamepad2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Bottom HUD: Non-overlapping Controls Hint & Contextual Zone Prompt */}
      <div className="fixed bottom-4 inset-x-4 z-20 pointer-events-none flex flex-col-reverse items-center gap-2 lg:flex-row lg:items-end lg:justify-between">
        {!touchControlsVisible ? (
          <div className="hidden sm:flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-[#181615]/88 border border-white/12 backdrop-blur-md shadow-lg">
            <div className="flex items-center gap-1 font-mono text-[11px] font-bold text-[#fffaf2]">
              {['W', 'A', 'S', 'D'].map((key) => (
                <kbd
                  key={key}
                  className="w-6 h-6 rounded-md bg-white/10 border border-white/20 flex items-center justify-center shadow-inner text-[#fbbf24]"
                >
                  {key}
                </kbd>
              ))}
            </div>
            <div className="text-xs text-[#d6cec4] leading-tight whitespace-nowrap">
              {vehicleMode === 'car' ? (
                <span>
                  <strong className="text-[#fffaf2]">Drive Car</strong> ·{' '}
                  <span className="text-[#a89f94]">Space Drift · L Lights · V Iron Man</span>
                </span>
              ) : (
                <span>
                  <strong className="text-[#fffaf2]">Fly Iron Man</strong> ·{' '}
                  <span className="text-[#a89f94]">Space Up · Shift Down · V Car</span>
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="hidden lg:block" aria-hidden="true" />
        )}

        {activeZoneDef && (
          <button
            type="button"
            onClick={() => onOpenZone(activeZoneDef.id)}
            className="pointer-events-auto flex items-center gap-3 px-4 py-2.5 rounded-lg bg-[#181615]/95 border border-[#d97706] text-[#fffaf2] text-sm font-semibold shadow-lg hover:bg-[#24201e] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Open {activeZoneDef.name}</span>
            {!touchControlsVisible && (
              <span className="hidden [@media(hover:hover)_and_(pointer:fine)]:inline-block text-xs font-mono text-[#fdba74] border border-[#d97706]/55 px-1.5 py-0.5 rounded">
                Press E
              </span>
            )}
          </button>
        )}
      </div>
    </>
  );
});

WorldHud.displayName = 'WorldHud';
