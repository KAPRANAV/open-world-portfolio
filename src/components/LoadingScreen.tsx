import { useEffect, useRef } from 'react';
import type { AssetLoadingProgress } from '../engine/assetQueue';

interface LoadingScreenProps {
  progress: AssetLoadingProgress;
  visible: boolean;
}

const LIQUID_LAYERS = [
  { baseY: 0.44, amp: 32, freq: 0.0042, speed: 0.85, color: 'rgba(180, 83, 9, 0.18)' },
  { baseY: 0.58, amp: 40, freq: 0.0034, speed: -0.65, color: 'rgba(217, 119, 6, 0.22)' },
  { baseY: 0.72, amp: 28, freq: 0.0052, speed: 1.05, color: 'rgba(245, 158, 11, 0.20)' },
  { baseY: 0.86, amp: 22, freq: 0.0064, speed: -0.9, color: 'rgba(251, 191, 36, 0.14)' },
];

export function LoadingScreen({ progress, visible }: LoadingScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!visible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;

    const drawWaves = (t: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      for (let l = 0; l < LIQUID_LAYERS.length; l++) {
        const layer = LIQUID_LAYERS[l];
        const y0 = h * layer.baseY;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w + 32; x += 32) {
          const wave1 = Math.sin(x * layer.freq + t * layer.speed + l * 1.4) * layer.amp;
          const wave2 =
            Math.cos(x * layer.freq * 1.7 - t * layer.speed * 0.75 + l) * (layer.amp * 0.45);
          ctx.lineTo(x, y0 + wave1 + wave2);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = layer.color;
        ctx.fill();
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawWaves(0);
    };

    resize();
    if (prefersReducedMotion) {
      window.addEventListener('resize', resize);
      return () => window.removeEventListener('resize', resize);
    }

    window.addEventListener('resize', resize);
    const start = performance.now();
    const render = (now: number) => {
      drawWaves((now - start) / 1000);
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [visible]);

  return (
    <div
      className={`loader-screen${visible ? '' : ' done'}`}
      id="loaderScreen"
      aria-label="Loading Pranav's Portfolio"
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none fixed inset-0 h-full w-full"
        aria-hidden="true"
      />
      <div className="loader-grid-bg" aria-hidden="true" />

      <div className="loader-content">
        <p className="loader-eyebrow">3D Open-World Portfolio</p>
        <h1 className="loader-text">Pranav&apos;s Portfolio</h1>

        <progress
          className="loader-progress"
          max={100}
          value={progress.percent}
          aria-label="Loading 3D world assets"
        />

        <div className="loader-meta">
          <p className="loader-tagline" role="status" aria-live="polite">
            {progress.currentLabel}
          </p>
          <span className="loader-percent tabular-nums">{progress.percent}%</span>
        </div>
      </div>
    </div>
  );
}
