import type { FeatureMode } from '../types/vision.ts';

export const GEMINI_GENERAL_MODEL = 'gemini-4-hydrogen';
export const GEMINI_HIGH_THROUGHPUT_MODEL = 'gemini-3.1-flash-lite';

export interface ClassifiedGeminiError {
  isRateLimit: boolean;
  isDailyQuota: boolean;
  isAuthError: boolean;
  isNotFound: boolean;
  isTransient: boolean;
  retryAfterSeconds: number | null;
  rawMessage: string;
}

/**
 * Extracts a retry delay in seconds from Gemini / Google RPC error strings,
 * handling both `"retryDelay":"17189s"` and `"Please retry in 4h46m29.14s"` / `"18.5s"`.
 */
export function parseRetryDelaySeconds(message: string): number | null {
  if (!message) return null;

  const rpcMatch = message.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (rpcMatch) {
    const secs = Math.ceil(Number(rpcMatch[1]));
    if (Number.isFinite(secs) && secs > 0) return secs;
  }

  const humanMatch = message.match(
    /retry in\s+(?:(\d+)h)?(?:(\d+)m)?(\d+(?:\.\d+)?)s/i
  );
  if (humanMatch) {
    const hours = humanMatch[1] ? Number(humanMatch[1]) : 0;
    const mins = humanMatch[2] ? Number(humanMatch[2]) : 0;
    const secs = humanMatch[3] ? Number(humanMatch[3]) : 0;
    const total = Math.ceil(hours * 3600 + mins * 60 + secs);
    if (Number.isFinite(total) && total > 0) return total;
  }

  return null;
}

export function classifyGeminiError(err: unknown): ClassifiedGeminiError {
  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const isRateLimit = /RESOURCE_EXHAUSTED|\b429\b|quota exceeded|rate[- ]limit/i.test(rawMessage);
  const retryAfterSeconds = parseRetryDelaySeconds(rawMessage);
  const isDailyQuota =
    isRateLimit &&
    (/PerDay|per day|DailyLimit/i.test(rawMessage) ||
      (retryAfterSeconds !== null && retryAfterSeconds > 180));
  const isAuthError = /API_KEY_INVALID|PERMISSION_DENIED|\b403\b|\b401\b/i.test(rawMessage);
  const isNotFound = /NOT_FOUND|\b404\b/i.test(rawMessage);
  const isTransient = /\b503\b|\b500\b|\b502\b|\b504\b|ETIMEDOUT|ECONNRESET|UNAVAILABLE|DEADLINE_EXCEEDED/i.test(
    rawMessage
  );

  return {
    isRateLimit,
    isDailyQuota,
    isAuthError,
    isNotFound,
    isTransient,
    retryAfterSeconds,
    rawMessage,
  };
}

/**
 * Selects the ordered list of Gemini models to try for a given VisionMate mode,
 * prioritizing `gemini-3.1-flash-lite` for continuous Live Walking (high Free-Tier
 * throughput + lowest latency) and automatically routing around any model currently
 * in a rate-limit/quota cooldown.
 */
export function selectCandidateModels(
  mode: FeatureMode,
  cooldownUntil: ReadonlyMap<string, number>,
  nowMs: number
): string[] {
  const preferredOrder =
    mode === 'live_walk'
      ? [GEMINI_HIGH_THROUGHPUT_MODEL, GEMINI_GENERAL_MODEL]
      : [GEMINI_GENERAL_MODEL, GEMINI_HIGH_THROUGHPUT_MODEL];

  const available = preferredOrder.filter((m) => (cooldownUntil.get(m) ?? 0) <= nowMs);
  if (available.length > 0) {
    return available;
  }

  // All models are currently in cooldown — return the one whose cooldown expires soonest
  // so a single check can still succeed if quota reset early.
  return [...preferredOrder].sort(
    (a, b) => (cooldownUntil.get(a) ?? 0) - (cooldownUntil.get(b) ?? 0)
  );
}

export function formatRetryWait(seconds: number): string {
  const clamped = Math.max(1, Math.ceil(seconds));
  if (clamped < 60) {
    return `${clamped} second${clamped === 1 ? '' : 's'}`;
  }
  const minutes = Math.ceil(clamped / 60);
  if (minutes < 60) {
    return `${minutes} minute${minutes === 1 ? '' : 's'}`;
  }
  const hours = Math.round(clamped / 3600);
  return `about ${hours} hour${hours === 1 ? '' : 's'}`;
}
