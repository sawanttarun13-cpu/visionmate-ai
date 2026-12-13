export const DEFAULT_MIN_FRAME_CHANGE = 0.045;
export const DEFAULT_MAX_SKIP_INTERVAL_MS = 20_000;

/**
 * Computes the normalized Mean Absolute Difference (0..1) between two tiny
 * grayscale frame signatures. Returns 1 when there is no previous signature
 * or dimensions differ so the first frame always triggers analysis.
 */
export function computeFrameChangeScore(
  prev: Uint8Array | null | undefined,
  next: Uint8Array | null | undefined
): number {
  if (!prev || !next || prev.length === 0 || prev.length !== next.length) {
    return 1;
  }

  let totalDiff = 0;
  for (let i = 0; i < prev.length; i++) {
    totalDiff += Math.abs(prev[i] - next[i]);
  }
  return totalDiff / (prev.length * 255);
}

/**
 * Decides whether a continuous Live Walking frame can be safely skipped without
 * sending an API request because the camera view is visually static (e.g., user
 * paused walking). Forces a fresh heartbeat check after `maxSkipIntervalMs`.
 */
export function shouldSkipUnchangedLiveFrame(params: {
  prevSignature: Uint8Array | null | undefined;
  nextSignature: Uint8Array | null | undefined;
  msSinceLastAnalysis: number;
  minChangeThreshold?: number;
  maxSkipIntervalMs?: number;
}): boolean {
  const {
    prevSignature,
    nextSignature,
    msSinceLastAnalysis,
    minChangeThreshold = DEFAULT_MIN_FRAME_CHANGE,
    maxSkipIntervalMs = DEFAULT_MAX_SKIP_INTERVAL_MS,
  } = params;

  if (!prevSignature || !nextSignature) {
    return false;
  }
  if (msSinceLastAnalysis >= maxSkipIntervalMs) {
    return false;
  }

  const score = computeFrameChangeScore(prevSignature, nextSignature);
  return score < minChangeThreshold;
}
