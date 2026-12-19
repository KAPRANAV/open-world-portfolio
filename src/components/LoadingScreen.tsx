import { PORTFOLIO_OWNER } from '../data/portfolioData';
import type { AssetLoadingProgress } from '../engine/assetQueue';

interface LoadingScreenProps {
  progress: AssetLoadingProgress;
  visible: boolean;
}

export function LoadingScreen({ progress, visible }: LoadingScreenProps) {
  return (
    <div
      className={`fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#181615] px-6 transition-opacity duration-500 ${
        visible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
      aria-live="polite"
      aria-busy={visible}
    >
      <div className="w-full max-w-md space-y-6 text-center">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#f59e0b]">
            3D Open-World Portfolio
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#fffaf2]">
            {PORTFOLIO_OWNER.studio}
          </h1>
          <p className="text-sm text-[#a89f94]">
            Preparing terrain, vehicles, forest canopy &amp; wildlife
          </p>
        </div>

        <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#221f1d]/90 p-5 shadow-2xl">
          <div className="flex items-center justify-between text-xs font-medium">
            <span className="truncate text-[#e7dfd5]">{progress.currentLabel}</span>
            <span className="ml-3 shrink-0 tabular-nums font-semibold text-[#f59e0b]">
              {progress.percent}%
            </span>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#d97706] via-[#f59e0b] to-[#fbbf24] transition-[width] duration-300 ease-out"
              style={{ width: `${progress.percent}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#9b9186] tabular-nums">
            <span>Loading 3D assets</span>
            <span>
              {progress.loaded} / {progress.total || 14} ready
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
