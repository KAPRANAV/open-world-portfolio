/**
 * Lightweight priority asset scheduler & frame-yielding utilities.
 * Prevents 13 simultaneous GLB downloads (~284 MB) from saturating the browser's
 * HTTP/1.1 connection pool and locking the main thread during startup.
 */

let initialReadyResolved = false;
let resolveInitialReady: (() => void) | null = null;
let initialReadyPromise: Promise<void> = new Promise((resolve) => {
  resolveInitialReady = resolve;
});

/**
 * Resets the initial-ready gate when a new WorldEngine instance mounts.
 */
export function resetAssetQueue(): void {
  initialReadyResolved = false;
  initialReadyPromise = new Promise((resolve) => {
    resolveInitialReady = resolve;
  });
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
 * Simple sequential async queue so heavy background GLB downloads/parses
 * run one at a time without competing for bandwidth or CPU.
 */
class SequentialAssetQueue {
  private tail: Promise<void> = Promise.resolve();

  enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.tail.then(task, task);
    this.tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}

export const backgroundGlbQueue = new SequentialAssetQueue();
