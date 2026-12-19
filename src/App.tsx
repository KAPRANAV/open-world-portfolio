import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Map as MapIcon, Navigation, X } from 'lucide-react';
import { ControlDock } from './components/ControlDock';
import { LoadingScreen } from './components/LoadingScreen';
import { MobileTouchPad } from './components/MobileTouchPad';
import { PortfolioDrawer } from './components/PortfolioDrawer';
import { WorldMapModal } from './components/WorldMapModal';
import { PORTFOLIO_OWNER, WORLD_ZONES } from './data/portfolioData';
import { AssetLoadingProgress, subscribeAssetProgress } from './engine/assetQueue';
import { WorldEngine } from './engine/WorldEngine';
import {
  CameraMode,
  EnvironmentPreset,
  MobileControlInput,
  PortfolioZoneId,
  TelemetrySnapshot,
  VehicleMode,
} from './types/portfolio';

const INITIAL_TELEMETRY: TelemetrySnapshot = {
  vehicleMode: 'car',
  speedKmh: 0,
  altitudeM: 0,
  rotorRpmPct: 22,
  boostEnergy: 1,
  surfaceType: 'trail',
  isDrifting: false,
  isAirborne: false,
  activeZone: null,
  nearestDistrict: 'about',
  activeRouteZone: null,
  routeDistanceM: 0,
  environmentPreset: 'sakura',
  headlightMode: 'on',
  headlightsActive: true,
  timeOfDay: 11.4,
  fps: 60,
  drawCalls: 0,
  triangles: 0,
  activeChunks: 0,
  totalChunks: 0,
  playerX: -12,
  playerZ: 21,
  playerHeading: 0.25,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<WorldEngine | null>(null);

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(INITIAL_TELEMETRY);
  const [vehicleMode, setVehicleMode] = useState<VehicleMode>('car');
  const [openDrawer, setOpenDrawer] = useState<PortfolioZoneId | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [dockExpanded, setDockExpanded] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>('isometric');
  const [autoCycle, setAutoCycle] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [touchVisible, setTouchVisible] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(pointer: coarse)').matches : false,
  );
  const [webglError, setWebglError] = useState<string | null>(null);
  const [worldReady, setWorldReady] = useState(false);
  const [assetProgress, setAssetProgress] = useState<AssetLoadingProgress>({
    total: 14,
    loaded: 0,
    percent: 0,
    currentLabel: 'Initializing 3D world...',
    allDone: false,
  });
  const [loadingScreenMounted, setLoadingScreenMounted] = useState(true);

  const allAssetsLoaded = worldReady && assetProgress.allDone;
  const overlayActive = openDrawer !== null || mapOpen || !allAssetsLoaded;
  const overlayActiveRef = useRef(overlayActive);
  overlayActiveRef.current = overlayActive;

  useEffect(() => {
    return subscribeAssetProgress(setAssetProgress);
  }, []);

  useEffect(() => {
    if (!allAssetsLoaded) return;
    const timer = window.setTimeout(() => setLoadingScreenMounted(false), 550);
    return () => window.clearTimeout(timer);
  }, [allAssetsLoaded]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new WorldEngine(mount, {
      onTelemetry: (snap) => setTelemetry(snap),
      onZoneTrigger: (zoneId) => {
        setMapOpen(false);
        setOpenDrawer(zoneId);
      },
      onVehicleModeChange: (mode) => setVehicleMode(mode),
      onWebGlError: (reason) => setWebglError(reason || null),
      onReady: () => setWorldReady(true),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setPaused(overlayActive);
  }, [overlayActive]);

  // Global keyboard shortcuts: M for Forest Map, H for Zen HUD toggle, Escape to close modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Escape') {
        setOpenDrawer(null);
        setMapOpen(false);
      } else if (e.code === 'KeyM' && !e.repeat) {
        setOpenDrawer(null);
        setMapOpen((prev) => !prev);
      } else if (e.code === 'KeyH' && !e.repeat && !overlayActiveRef.current) {
        setDockExpanded((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleVehicleModeChange = useCallback((mode: VehicleMode) => {
    setVehicleMode(mode);
    engineRef.current?.setVehicleMode(mode);
  }, []);

  const handleCameraChange = useCallback((mode: CameraMode) => {
    setCameraMode(mode);
    engineRef.current?.setCameraMode(mode);
  }, []);

  const handleEnvironmentPreset = useCallback((preset: EnvironmentPreset) => {
    setAutoCycle(false);
    engineRef.current?.setEnvironmentPreset(preset);
  }, []);

  const handleTimeScrub = useCallback((hours: number) => {
    setAutoCycle(false);
    engineRef.current?.setAutoCycleTime(false);
    engineRef.current?.setTimeOfDay(hours);
  }, []);

  const handleToggleAutoCycle = useCallback(() => {
    setAutoCycle((prev) => {
      const next = !prev;
      engineRef.current?.setAutoCycleTime(next);
      return next;
    });
  }, []);

  const handleSelectRoute = useCallback((zoneId: PortfolioZoneId | null) => {
    engineRef.current?.setNavigationRoute(zoneId);
  }, []);

  const handleCycleHeadlights = useCallback(() => {
    engineRef.current?.cycleHeadlightMode();
  }, []);

  const handleResetWorld = useCallback(() => {
    engineRef.current?.resetVehicles();
  }, []);

  const handleHonk = useCallback(() => {
    engineRef.current?.honkHorn();
  }, []);

  const handleToggleAudio = useCallback(() => {
    const enabled = engineRef.current?.toggleAudio() ?? false;
    setAudioEnabled(enabled);
  }, []);

  const handleMobileInput = useCallback((input: MobileControlInput) => {
    engineRef.current?.setMobileInput(input);
  }, []);

  const activeRouteMeta = telemetry.activeRouteZone
    ? WORLD_ZONES.find((z) => z.id === telemetry.activeRouteZone) ?? null
    : null;

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#181615]">
      {/* Isolated WebGL Forest Canvas */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full" />

      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#181615] p-6">
          <div className="max-w-md rounded-xl bg-[#221f1d] border border-white/12 p-6 text-center space-y-3">
            <h1 className="font-display text-xl font-bold text-[#fffaf2]">
              {PORTFOLIO_OWNER.studio}
            </h1>
            <p className="text-sm text-[#d6cec4]">{webglError}</p>
            <button
              type="button"
              onClick={() => setOpenDrawer('about')}
              className="px-4 py-2 rounded-lg bg-[#d97706] text-sm font-semibold text-white cursor-pointer"
            >
              Open Portfolio
            </button>
          </div>
        </div>
      )}

      {loadingScreenMounted && !webglError && (
        <LoadingScreen progress={assetProgress} visible={!allAssetsLoaded} />
      )}

      {/* Minimal Top Bar — Zero Center Viewport Occlusion */}
      <header className="fixed top-4 inset-x-4 sm:inset-x-6 z-20 flex items-center justify-end gap-4 pointer-events-none">
        {/* Optional Active Route Guide */}
        {activeRouteMeta && (
          <div className="pointer-events-auto mr-auto flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#181615]/92 border border-white/12 text-xs font-medium text-[#fbbf24] whitespace-nowrap">
            <Navigation className="w-3.5 h-3.5" />
            <span>
              {activeRouteMeta.shortLabel} ({telemetry.routeDistanceM}m)
            </span>
            <button
              type="button"
              onClick={() => handleSelectRoute(null)}
              title="Clear navigation path"
              aria-label="Clear navigation path"
              className="p-0.5 rounded hover:bg-white/12 text-[#d6cec4] hover:text-white cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Top-Right: Valley Map & Portfolio Index Buttons */}
        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setOpenDrawer(null);
              setMapOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#181615]/92 hover:bg-[#24201e] border border-white/14 text-xs sm:text-sm font-semibold text-[#fffaf2] transition-colors cursor-pointer whitespace-nowrap"
          >
            <MapIcon className="w-4 h-4 text-[#f59e0b]" />
            <span>Map</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMapOpen(false);
              setOpenDrawer(telemetry.activeZone ?? 'about');
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#d97706] hover:bg-[#b45309] text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-4 h-4" />
            <span>Portfolio</span>
          </button>
        </div>
      </header>

      {/* Responsive Mobile Touch Pedals (4x4 Car & Helicopter Flight) */}
      <MobileTouchPad
        visible={touchVisible && !overlayActive}
        vehicleMode={vehicleMode}
        onChange={handleMobileInput}
      />

      {/* Unified Collapsible Left-Side Control Dock */}
      {!overlayActive && (
        <ControlDock
          telemetry={telemetry}
          dockExpanded={dockExpanded}
          onToggleDock={() => setDockExpanded((prev) => !prev)}
          vehicleMode={vehicleMode}
          onVehicleModeChange={handleVehicleModeChange}
          cameraMode={cameraMode}
          onCameraChange={handleCameraChange}
          autoCycle={autoCycle}
          onToggleAutoCycle={handleToggleAutoCycle}
          onEnvironmentPreset={handleEnvironmentPreset}
          onTimeScrub={handleTimeScrub}
          onSelectRoute={handleSelectRoute}
          onOpenZone={(zone) => setOpenDrawer(zone)}
          onOpenMap={() => setMapOpen(true)}
          onCycleHeadlights={handleCycleHeadlights}
          onResetWorld={handleResetWorld}
          onHonk={handleHonk}
          audioEnabled={audioEnabled}
          onToggleAudio={handleToggleAudio}
          touchControlsVisible={touchVisible}
          onToggleTouchControls={() => setTouchVisible((prev) => !prev)}
        />
      )}

      {/* Interactive Topographical Forest Map Modal */}
      <WorldMapModal
        open={mapOpen}
        onClose={() => setMapOpen(false)}
        telemetry={telemetry}
        onSelectRoute={handleSelectRoute}
        onOpenZoneDetails={(zone) => setOpenDrawer(zone)}
      />

      {/* Editorial Portfolio Drawer (About, Projects, Skills, Experience, Contact Me) */}
      <PortfolioDrawer
        openSection={openDrawer}
        onSelectSection={(sec) => setOpenDrawer(sec)}
        onClose={() => setOpenDrawer(null)}
        onDriveToSection={(sec) => handleSelectRoute(sec)}
        telemetry={telemetry}
      />
    </main>
  );
}
