import { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import type { AssetLoadingProgress } from '../engine/assetQueue';

interface LoadingScreenProps {
  progress: AssetLoadingProgress;
  visible: boolean;
}

const LIQUID_LAYERS = [
  { baseY: 0.42, amp: 34, freq: 0.0042, speed: 0.85, color: 'rgba(180, 83, 9, 0.18)' },
  { baseY: 0.56, amp: 42, freq: 0.0034, speed: -0.65, color: 'rgba(217, 119, 6, 0.22)' },
  { baseY: 0.70, amp: 30, freq: 0.0052, speed: 1.05, color: 'rgba(245, 158, 11, 0.20)' },
  { baseY: 0.84, amp: 24, freq: 0.0064, speed: -0.9, color: 'rgba(251, 191, 36, 0.14)' },
];

export function LoadingScreen({ progress, visible }: LoadingScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!visible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const start = performance.now();
    const render = (now: number) => {
      const t = (now - start) / 1000;
      const w = window.innerWidth;
      const h = window.innerHeight;

      ctx.clearRect(0, 0, w, h);

      // Flowing full-screen liquid waves
      for (let l = 0; l < LIQUID_LAYERS.length; l++) {
        const layer = LIQUID_LAYERS[l];
        const y0 = h * layer.baseY;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w + 24; x += 24) {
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
      aria-live="polite"
      aria-busy={visible}
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none fixed inset-0 h-full w-full"
        aria-hidden="true"
      />
      <div className="loader-grid-bg" aria-hidden="true" />

      <motion.div
        className="loader-content"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
      >
        <p className="loader-eyebrow">3D Open-World Portfolio</p>

        <div className="loader-mark" aria-hidden="true">
          <span className="loader-text">Pranav&apos;s Portfolio</span>
        </div>

        <div className="loader-bar-track">
          <div
            className="loader-bar-fill"
            id="loaderFill"
            style={{ width: `${progress.percent}%` }}
          />
        </div>

        <div className="loader-meta">
          <p className="loader-tagline">{progress.currentLabel}</p>
          <span className="loader-percent">{progress.percent}%</span>
        </div>
      </motion.div>
    </div>
  );
}
