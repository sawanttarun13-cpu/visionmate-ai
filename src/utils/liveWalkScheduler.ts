import type { AnalysisResult, SafetyPriority } from '../types/vision';

export interface LiveWalkSpeechState {
  lastSpokenAt: number;
  lastSpokenText: string;
  lastPriority?: SafetyPriority;
  lastAmbientSpokenAt: number;
}

export interface LiveWalkSpeechDecision {
  shouldSpeak: boolean;
  interrupt: boolean;
  playAlertTone: boolean;
  assertiveAnnounce: boolean;
  reason: string;
}

const MEDIUM_DEDUPE_MS = 8_000;
const HIGH_DEDUPE_MS = 3_500;
const AMBIENT_MIN_INTERVAL_MS = 7_500;

function normalizeForCompare(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * Pure alert-prioritization decision engine for Live Walking Mode.
 * - HIGH hazards always interrupt ongoing speech and play an alert tone (with short 3.5s exact-repeat guard).
 * - MEDIUM hazards prioritize over ambient surroundings and speak promptly (8s exact-repeat guard).
 * - LOW routine surroundings never interrupt alerts, stay completely silent when `alertsOnly` is enabled,
 *   and only speak in Alert-First Surroundings mode when the scene meaningfully changed.
 * - UNCERTAIN (blocked/dark camera) alerts the walker if visibility is lost, with cooldown.
 */
export function decideLiveWalkSpeech(params: {
  result: AnalysisResult;
  alertsOnly: boolean;
  isCurrentlySpeaking: boolean;
  nowMs: number;
  state: LiveWalkSpeechState;
}): LiveWalkSpeechDecision {
  const { result, alertsOnly, isCurrentlySpeaking, nowMs, state } = params;
  const priority: SafetyPriority = result.priority ?? 'LOW';
  const normalizedCurrent = normalizeForCompare(result.speak_response);
  const normalizedPrev = normalizeForCompare(state.lastSpokenText);
  const isSameText =
    normalizedCurrent.length > 0 && normalizedCurrent === normalizedPrev;
  const msSinceLastSpoken = nowMs - state.lastSpokenAt;
  const msSinceAmbient = nowMs - state.lastAmbientSpokenAt;

  // Priority 1: HIGH immediate hazard (steps, stairs, floor obstacle, wet sign, vehicle)
  if (priority === 'HIGH') {
    if (isSameText && msSinceLastSpoken < HIGH_DEDUPE_MS) {
      return {
        shouldSpeak: false,
        interrupt: false,
        playAlertTone: false,
        assertiveAnnounce: false,
        reason: 'Identical high-priority alert just announced.',
      };
    }
    return {
      shouldSpeak: true,
      interrupt: true,
      playAlertTone: true,
      assertiveAnnounce: true,
      reason: 'High-priority walking hazard detected.',
    };
  }

  // Priority 2: MEDIUM potential obstacle (bag to side, furniture edge, doorway, clutter)
  if (priority === 'MEDIUM') {
    if (isSameText && msSinceLastSpoken < MEDIUM_DEDUPE_MS) {
      return {
        shouldSpeak: false,
        interrupt: false,
        playAlertTone: false,
        assertiveAnnounce: false,
        reason: 'Identical medium-priority alert recently spoken.',
      };
    }
    return {
      shouldSpeak: true,
      interrupt: state.lastPriority !== 'HIGH',
      playAlertTone: true,
      assertiveAnnounce: true,
      reason: 'Medium-priority obstacle alert detected.',
    };
  }

  // Priority 3: UNCERTAIN (camera blocked, very dark, severe blur)
  if (priority === 'UNCERTAIN') {
    if (isSameText && msSinceLastSpoken < MEDIUM_DEDUPE_MS) {
      return {
        shouldSpeak: false,
        interrupt: false,
        playAlertTone: false,
        assertiveAnnounce: false,
        reason: 'Visibility limitation already announced.',
      };
    }
    return {
      shouldSpeak: true,
      interrupt: false,
      playAlertTone: false,
      assertiveAnnounce: false,
      reason: 'Camera visibility is uncertain while walking.',
    };
  }

  // Priority 4: LOW (no immediate hazard visible)
  if (alertsOnly) {
    return {
      shouldSpeak: false,
      interrupt: false,
      playAlertTone: false,
      assertiveAnnounce: false,
      reason: 'Alerts-only walking mode suppresses routine non-hazard scenery.',
    };
  }

  // In Alert-First Surroundings mode, never interrupt ongoing speech for routine scenery
  if (isCurrentlySpeaking) {
    return {
      shouldSpeak: false,
      interrupt: false,
      playAlertTone: false,
      assertiveAnnounce: false,
      reason: 'Skipped routine surroundings update while speech is already active.',
    };
  }

  // Avoid repetitive chatter if scene has not meaningfully changed
  if (result.scene_changed === false && state.lastAmbientSpokenAt > 0) {
    return {
      shouldSpeak: false,
      interrupt: false,
      playAlertTone: false,
      assertiveAnnounce: false,
      reason: 'Surroundings unchanged since last narration.',
    };
  }

  if (isSameText && msSinceAmbient < AMBIENT_MIN_INTERVAL_MS * 2) {
    return {
      shouldSpeak: false,
      interrupt: false,
      playAlertTone: false,
      assertiveAnnounce: false,
      reason: 'Routine surroundings description recently spoken.',
    };
  }

  if (state.lastAmbientSpokenAt > 0 && msSinceAmbient < AMBIENT_MIN_INTERVAL_MS) {
    return {
      shouldSpeak: false,
      interrupt: false,
      playAlertTone: false,
      assertiveAnnounce: false,
      reason: 'Waiting for ambient surroundings pacing interval.',
    };
  }

  return {
    shouldSpeak: true,
    interrupt: false,
    playAlertTone: false,
    assertiveAnnounce: false,
    reason: 'New surroundings orientation while walking.',
  };
}
