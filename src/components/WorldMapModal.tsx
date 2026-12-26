import React, { useEffect, useMemo, useRef } from 'react';
import { BookOpen, Compass, Navigation, X } from 'lucide-react';
import { WORLD_ZONES } from '../data/portfolioData';
import { computeNavigationPath } from '../engine/navigation';
import {
  distanceToTrail,
  FOREST_BRIDGES,
  RIVER_WATER_LEVEL,
  riverCenterX,
  riverHalfWidth,
  terrainHeightAt,
} from '../engine/terrain';
import { PortfolioZoneId, TelemetrySnapshot } from '../types/portfolio';

interface WorldMapModalProps {
  open: boolean;
  onClose: () => void;
  telemetry: TelemetrySnapshot;
  onSelectRoute: (zoneId: PortfolioZoneId | null) => void;
  onOpenZoneDetails: (zoneId: PortfolioZoneId) => void;
}

const WORLD_SPAN = 112; // maps [-112..112] to [0..440]
const MAP_SIZE = 440;

function toMap(v: number): number {
  return ((v + WORLD_SPAN) / (WORLD_SPAN * 2)) * MAP_SIZE;
}

function hash2d(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/**
 * Renders a realistic hillshaded forest-world topographical relief canvas:
 * real mountain relief shadows, forested canopy stippling, plowed agricultural crop plots,
 * meandering turquoise river with sandy banks, waterfall foam pools, and woodland trails.
 */
function paintRealisticForestMap(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = MAP_SIZE;
  const H = MAP_SIZE;
  const img = ctx.createImageData(W, H);
  const data = img.data;

  // Sun coming from North-West for classic cartographic shaded relief
  const sunX = -0.62;
  const sunY = 0.54;
  const sunZ = -0.56;

  for (let py = 0; py < H; py++) {
    const wz = (py / H) * WORLD_SPAN * 2 - WORLD_SPAN;
    const rCx = riverCenterX(wz);
    const rHw = riverHalfWidth(wz);

    for (let px = 0; px < W; px++) {
      const wx = (px / W) * WORLD_SPAN * 2 - WORLD_SPAN;
      const h = terrainHeightAt(wx, wz);

      // Finite-difference slope for directional topographic hillshading
      const hR = terrainHeightAt(wx + 1.8, wz);
      const hD = terrainHeightAt(wx, wz + 1.8);
      const nx = h - hR;
      const ny = 1.8;
      const nz = h - hD;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      const shade = Math.max(0.45, Math.min(1.28, 0.72 + ((nx * sunX + ny * sunY + nz * sunZ) / nLen) * 0.75));

      let r = 64;
      let g = 104;
      let b = 56;

      // Elevation & biome base coloring
      const distCenter = Math.hypot(wx, wz);
      if (h < RIVER_WATER_LEVEL - 0.04) {
        // Deep to shallow shimmering river water
        const depthT = Math.min(1, (RIVER_WATER_LEVEL - h) / 1.55);
        r = 34 - depthT * 14;
        g = 132 - depthT * 26;
        b = 152 - depthT * 12;
      } else {
        const meadowNoise = Math.sin(wx * 0.08 + wz * 0.07) * 0.5 + 0.5;
        r = 68 + meadowNoise * 22;
        g = 112 + meadowNoise * 24;
        b = 58 + meadowNoise * 14;

        // Higher foothills & rocky mountain rim
        if (distCenter > 82 && h > 4.2) {
          const rockT = Math.min(1, (h - 4.2) / 11);
          r = r * (1 - rockT) + 124 * rockT;
          g = g * (1 - rockT) + 118 * rockT;
          b = b * (1 - rockT) + 106 * rockT;
        }
        // Subtle alpine snow-dusting on very highest rim peaks
        if (h > 13.5) {
          const peakT = Math.min(0.75, (h - 13.5) / 8);
          r = r * (1 - peakT) + 210 * peakT;
          g = g * (1 - peakT) + 216 * peakT;
          b = b * (1 - peakT) + 220 * peakT;
        }

        // Sandy/pebbly riverbanks
        const rDist = Math.abs(wx - rCx);
        if (rDist < rHw + 3.6) {
          const bt = Math.max(0, 1 - Math.max(0, rDist - rHw) / 3.6);
          r = r * (1 - bt * 0.75) + 168 * bt * 0.75;
          g = g * (1 - bt * 0.75) + 150 * bt * 0.75;
          b = b * (1 - bt * 0.75) + 114 * bt * 0.75;
        }

        // Warm ochre dirt woodland trails
        const tDist = distanceToTrail(wx, wz);
        if (tDist < 3.9) {
          const tt = Math.max(0, 1 - tDist / 3.9);
          const smooth = tt * tt * (3 - 2 * tt);
          r = r * (1 - smooth * 0.85) + 178 * smooth * 0.85;
          g = g * (1 - smooth * 0.85) + 144 * smooth * 0.85;
          b = b * (1 - smooth * 0.85) + 104 * smooth * 0.85;
        }

        // Subtle topographic elevation contour rings every 3.5m
        const contour = Math.abs(((h % 3.5) + 3.5) % 3.5 - 1.75);
        if (contour > 1.66 && h > 1.2) {
          r *= 0.9;
          g *= 0.9;
          b *= 0.9;
        }
      }

      const idx = (py * W + px) * 4;
      data[idx] = Math.min(255, Math.max(0, Math.round(r * shade)));
      data[idx + 1] = Math.min(255, Math.max(0, Math.round(g * shade)));
      data[idx + 2] = Math.min(255, Math.max(0, Math.round(b * shade)));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Paint hundreds of realistic tiny shaded forest tree crowns across wooded terrain!
  for (let i = 0; i < 620; i++) {
    const wx = (hash2d(i, 11) - 0.5) * (WORLD_SPAN * 1.9);
    const wz = (hash2d(i, 23) - 0.5) * (WORLD_SPAN * 1.9);
    const rDist = Math.abs(wx - riverCenterX(wz));
    if (rDist < riverHalfWidth(wz) + 3.4) continue;
    if (distanceToTrail(wx, wz) < 4.8) continue;

    let nearZone = false;
    for (const zDef of WORLD_ZONES) {
      if (Math.hypot(wx - zDef.x, wz - zDef.z) < 12) {
        nearZone = true;
        break;
      }
    }
    if (nearZone) continue;

    const sx = toMap(wx);
    const sy = toMap(wz);
    const rad = 2.6 + hash2d(i, 37) * 3.1;
    const isConifer = hash2d(i, 41) > 0.42;

    // Soft tree canopy ground shadow (SE)
    ctx.fillStyle = 'rgba(12, 22, 14, 0.34)';
    ctx.beginPath();
    ctx.arc(sx + 1.4, sy + 1.5, rad, 0, Math.PI * 2);
    ctx.fill();

    // Canopy crown body
    ctx.fillStyle = isConifer
      ? hash2d(i, 53) > 0.5
        ? '#264d2e'
        : '#1f4127'
      : hash2d(i, 59) > 0.82
        ? '#8b6e2f'
        : '#3d6e35';
    ctx.beginPath();
    ctx.arc(sx, sy, rad, 0, Math.PI * 2);
    ctx.fill();

    // Sunlit NW crown highlight speck
    ctx.fillStyle = isConifer ? 'rgba(120, 185, 115, 0.35)' : 'rgba(166, 212, 122, 0.42)';
    ctx.beginPath();
    ctx.arc(sx - rad * 0.28, sy - rad * 0.28, rad * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle parchment-tinted outer vignette framing the valley map
  const vig = ctx.createRadialGradient(W / 2, H / 2, W * 0.36, W / 2, H / 2, W * 0.68);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(14, 18, 15, 0.52)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

let cachedReliefCanvas: HTMLCanvasElement | null = null;

function getCachedForestMap(): HTMLCanvasElement {
  if (cachedReliefCanvas) return cachedReliefCanvas;
  const offscreen = document.createElement('canvas');
  offscreen.width = MAP_SIZE;
  offscreen.height = MAP_SIZE;
  paintRealisticForestMap(offscreen);
  cachedReliefCanvas = offscreen;
  return offscreen;
}

export const WorldMapModal: React.FC<WorldMapModalProps> = ({
  open,
  onClose,
  telemetry,
  onSelectRoute,
  onOpenZoneDetails,
}) => {
  const reliefCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open || !reliefCanvasRef.current) return;
    const ctx = reliefCanvasRef.current.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(getCachedForestMap(), 0, 0);
  }, [open]);

  const activeRouteSvgPath = useMemo(() => {
    if (!open || !telemetry.activeRouteZone) return '';
    const points = computeNavigationPath(
      telemetry.playerX,
      telemetry.playerZ,
      telemetry.activeRouteZone,
    );
    if (points.length < 2) return '';
    return points
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${toMap(pt.x).toFixed(1)} ${toMap(pt.z).toFixed(1)}`)
      .join(' ');
  }, [open, telemetry.activeRouteZone, telemetry.playerX, telemetry.playerZ]);

  if (!open) return null;

  const px = toMap(telemetry.playerX);
  const py = toMap(telemetry.playerZ);
  const headingDeg = (-telemetry.playerHeading * 180) / Math.PI;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/62 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Realistic forest valley world map"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl rounded-2xl bg-[#181615] border border-white/12 text-[#f5f1eb] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Map Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Compass className="w-5 h-5 text-[#f59e0b]" />
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight text-[#fffaf2]">
                Forest Valley World Map
              </h2>
              <p className="text-xs text-[#b5aba0]">
                Select any portfolio Flex display to project a glowing ground route across trails and bridges
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-medium text-[#f5f1eb] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Close</span>
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Two-Column Body: Realistic Relief Forest World Map + Destination Directory */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-6 overflow-y-auto">
          <div className="lg:col-span-7 flex flex-col gap-3">
            <div className="relative aspect-square w-full max-w-[440px] mx-auto rounded-xl bg-[#1c261d] border border-white/15 overflow-hidden shadow-inner">
              {/* Procedural Hillshaded Realistic Forest Relief Canvas */}
              <canvas
                ref={reliefCanvasRef}
                width={MAP_SIZE}
                height={MAP_SIZE}
                className="w-full h-full block"
              />

              {/* Crisp Interactive Cartographic Vector Overlay */}
              <svg
                viewBox={`0 0 ${MAP_SIZE} ${MAP_SIZE}`}
                className="absolute inset-0 w-full h-full block"
                role="img"
                aria-label="Illustrated forest world map showing hills, forest canopy, farms, waterfalls, river, bridges, and portfolio flex displays"
              >
                {/* Wooden Bridges */}
                {FOREST_BRIDGES.map((b) => (
                  <g
                    key={b.id}
                    transform={`translate(${toMap(b.x)}, ${toMap(b.z)}) rotate(${(-b.rotationY * 180) / Math.PI})`}
                  >
                    <rect
                      x="-16"
                      y="-4.5"
                      width="32"
                      height="9"
                      rx="2"
                      fill="#8c5e35"
                      stroke="#f6e6cf"
                      strokeWidth="1.2"
                    />
                  </g>
                ))}

                {/* Active Ground Navigation Route Polyline */}
                {activeRouteSvgPath && (
                  <g>
                    <path
                      d={activeRouteSvgPath}
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity="0.3"
                    />
                    <path
                      d={activeRouteSvgPath}
                      fill="none"
                      stroke="#fbbf24"
                      strokeWidth="3.4"
                      strokeDasharray="8 5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                )}

                {/* Five Portfolio Flex Display Pins */}
                {WORLD_ZONES.map((zone) => {
                  const zx = toMap(zone.x);
                  const zy = toMap(zone.z);
                  const isActive = telemetry.activeZone === zone.id;
                  const isRouted = telemetry.activeRouteZone === zone.id;
                  return (
                    <g
                      key={zone.id}
                      transform={`translate(${zx}, ${zy})`}
                      className="cursor-pointer"
                      onClick={() => {
                        onSelectRoute(zone.id);
                        onClose();
                      }}
                    >
                      <circle
                        r={isRouted ? 18 : isActive ? 16 : 12}
                        fill={zone.accentHex}
                        fillOpacity={isRouted ? '0.38' : '0.26'}
                        stroke={isRouted ? '#fbbf24' : '#fffaf2'}
                        strokeWidth={isRouted || isActive ? 2.2 : 1.3}
                      />
                      <circle r="5" fill={zone.accentHex} stroke="#181615" strokeWidth="1.2" />
                      <rect
                        x="-32"
                        y="-28"
                        width="64"
                        height="15"
                        rx="4"
                        fill="rgba(20, 18, 17, 0.86)"
                      />
                      <text
                        y="-17.5"
                        textAnchor="middle"
                        fill="#fffaf2"
                        fontSize="10"
                        fontWeight="700"
                        fontFamily="Outfit, sans-serif"
                      >
                        {zone.shortLabel}
                      </text>
                    </g>
                  );
                })}

                {/* Live Player Vehicle Marker */}
                <g transform={`translate(${px}, ${py}) rotate(${headingDeg})`}>
                  <circle r="11" fill="rgba(255, 250, 242, 0.24)" />
                  <polygon
                    points="0,-10 7,7.5 0,3.8 -7,7.5"
                    fill="#ffffff"
                    stroke="#181615"
                    strokeWidth="1.6"
                  />
                </g>

                {/* Cartographic Compass Rose */}
                <g transform="translate(404, 38)">
                  <circle r="19" fill="rgba(18, 22, 19, 0.72)" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
                  <polygon points="0,-13 3.2,0 0,3 -3.2,0" fill="#f59e0b" />
                  <polygon points="0,13 3.2,0 0,-3 -3.2,0" fill="#d6cec4" opacity="0.6" />
                  <text y="-14.5" textAnchor="middle" fill="#fffaf2" fontSize="9" fontWeight="700">
                    N
                  </text>
                </g>

                {/* Map Scale Bar (50 meters) */}
                <g transform="translate(18, 418)">
                  <rect x="-4" y="-12" width="108" height="20" rx="4" fill="rgba(18, 22, 19, 0.72)" />
                  <line x1="4" y1="2" x2="100" y2="2" stroke="#f5f1eb" strokeWidth="2" />
                  <line x1="4" y1="-2" x2="4" y2="5" stroke="#f5f1eb" strokeWidth="1.5" />
                  <line x1="100" y1="-2" x2="100" y2="5" stroke="#f5f1eb" strokeWidth="1.5" />
                  <text x="52" y="-3" textAnchor="middle" fill="#e7e0d6" fontSize="9" fontFamily="monospace">
                    50 m
                  </text>
                </g>
              </svg>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-[#b5aba0]">
              <span>
                White Arrow: Your{' '}
                {telemetry.vehicleMode === 'ironman' ? 'Iron Man' : '4x4 SUV'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-[#fbbf24]">Amber Dashed: Ground Route</span>
            </div>
          </div>

          {/* Destination List with Live Distance & Ground Route Actions */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-4">
            <div className="divide-y divide-white/10">
              {WORLD_ZONES.map((zone) => {
                const dist = Math.round(
                  Math.hypot(zone.x - telemetry.playerX, zone.z - telemetry.playerZ),
                );
                const isHere = telemetry.activeZone === zone.id;
                const isRouted = telemetry.activeRouteZone === zone.id;
                return (
                  <div key={zone.id} className="py-3.5 first:pt-0 space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-[#fffaf2]">{zone.name}</div>
                        <div className="text-xs text-[#a89f95]">
                          {zone.cabinTitle} · {zone.subtitle}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-xs text-[#fdba74] whitespace-nowrap">
                        {isHere ? 'Here' : `${dist} m`}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {isRouted ? (
                        <button
                          type="button"
                          onClick={() => onSelectRoute(null)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white/12 hover:bg-white/18 text-xs font-medium text-[#fbbf24] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Clear Path</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectRoute(zone.id);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#d97706] hover:bg-[#b45309] text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          <span>Show Path</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenZoneDetails(zone.id);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white/8 hover:bg-white/14 text-xs font-medium text-[#f5f1eb] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Open Details</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
