import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Lightweight priority asset scheduler, shared Draco GLTF loader, retry helper,
 * and loading progress tracker for the startup loading screen.
 */

export interface AssetLoadingProgress {
  total: number;
  loaded: number;
  percent: number;
  currentLabel: string;
  allDone: boolean;
}

type ProgressListener = (progress: AssetLoadingProgress) => void;

const pendingTasks = new Map<string, string>();
let totalRegistered = 0;
let totalCompleted = 0;
let lastCompletedLabel = 'Initializing 3D world...';
const progressListeners = new Set<ProgressListener>();

let sharedDracoLoader: DRACOLoader | null = null;

function getDracoLoader(): DRACOLoader {
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath('/draco/');
    sharedDracoLoader.preload();
  }
  return sharedDracoLoader;
}

/**
 * Creates a GLTFLoader configured with self-hosted Draco decompression (/draco/).
 */
export function createConfiguredGltfLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  loader.setDRACOLoader(getDracoLoader());
  return loader;
}

/**
 * Loads a GLB/GLTF with automatic retry on transient HTTP/2 or network drops.
 */
export async function loadGltfWithRetry(
  loader: GLTFLoader,
  url: string,
  retries = 2,
): Promise<GLTF> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await loader.loadAsync(url);
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

function getProgressSnapshot(): AssetLoadingProgress {
  const total = Math.max(totalRegistered, 1);
  const loaded = Math.min(totalCompleted, total);
  const allDone = totalRegistered > 0 && pendingTasks.size === 0 && totalCompleted >= totalRegistered;
  const firstPending = pendingTasks.values().next().value as string | undefined;
  return {
    total: totalRegistered,
    loaded,
    percent: allDone ? 100 : Math.min(99, Math.round((loaded / total) * 100)),
    currentLabel: allDone ? 'World ready!' : firstPending ?? lastCompletedLabel,
    allDone,
  };
}

function emitProgress(): void {
  const snap = getProgressSnapshot();
  for (const listener of progressListeners) {
    listener(snap);
  }
}

export function registerAssetTask(id: string, label: string): void {
  if (!pendingTasks.has(id)) {
    pendingTasks.set(id, label);
    totalRegistered += 1;
    emitProgress();
  }
}

export function completeAssetTask(id: string, label?: string): void {
  if (pendingTasks.delete(id)) {
    totalCompleted += 1;
    if (label) {
      lastCompletedLabel = label;
    }
    emitProgress();
  }
}

export function subscribeAssetProgress(listener: ProgressListener): () => void {
  progressListeners.add(listener);
  listener(getProgressSnapshot());
  return () => {
    progressListeners.delete(listener);
  };
}

let initialReadyResolved = false;
let resolveInitialReady: (() => void) | null = null;
let initialReadyPromise: Promise<void> = new Promise((resolve) => {
  resolveInitialReady = resolve;
});

/**
 * Resets the initial-ready gate and progress counters when a new WorldEngine mounts.
 */
export function resetAssetQueue(): void {
  initialReadyResolved = false;
  initialReadyPromise = new Promise((resolve) => {
    resolveInitialReady = resolve;
  });
  pendingTasks.clear();
  totalRegistered = 0;
  totalCompleted = 0;
  lastCompletedLabel = 'Initializing 3D world...';
  emitProgress();
}

/**
 * Signals that critical startup assets (car, terrain, Rapier physics) are ready
 * and background asset streaming may begin.
 */
export function signalInitialWorldReady(): void {
  if (!initialReadyResolved) {
    initialReadyResolved = true;
    resolveInitialReady?.();
  }
}

/**
 * Resolves once critical startup assets are ready (or after a safety timeout
 * so background loaders never hang indefinitely if physics init fails).
 */
export function waitForInitialWorldReady(maxWaitMs = 4000): Promise<void> {
  if (initialReadyResolved) return Promise.resolve();
  return Promise.race([
    initialReadyPromise,
    new Promise<void>((resolve) => {
      setTimeout(resolve, maxWaitMs);
    }),
  ]);
}

/**
 * Yields to the browser for `count` animation frames (or short timers if tab is hidden)
 * so rendering and input remain smooth between heavy GLB parses.
 */
export async function yieldFrames(count = 1): Promise<void> {
  for (let i = 0; i < count; i++) {
    await new Promise<void>((resolve) => {
      if (typeof document !== 'undefined' && document.hidden) {
        setTimeout(resolve, 16);
      } else if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => resolve());
      } else {
        setTimeout(resolve, 16);
      }
    });
  }
}

/**
 * Bounded-concurrency async queue so GLB downloads run in parallel (up to `maxConcurrent`)
 * without starving HTTP/2 or locking the main thread.
 */
class ConcurrentAssetQueue {
  private active = 0;
  private readonly queue: Array<() => void> = [];

  constructor(private readonly maxConcurrent: number) {}

  enqueue<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const run = () => {
        this.active += 1;
        task()
          .then(resolve, reject)
          .finally(() => {
            this.active -= 1;
            const next = this.queue.shift();
            if (next) next();
          });
      };

      if (this.active < this.maxConcurrent) {
        run();
      } else {
        this.queue.push(run);
      }
    });
  }
}

export const backgroundGlbQueue = new ConcurrentAssetQueue(3);
