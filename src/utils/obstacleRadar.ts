import type {
  HorizontalZone,
  NormalizedBox,
  ObstacleDetection,
  RelativeProximity,
  SafetyPriority,
} from '../types/vision.ts';

export interface RawCocoDetection {
  bbox: [number, number, number, number]; // [x, y, width, height] in source pixels
  class: string;
  score: number;
}

export interface RadarHistoryEntry {
  label: string;
  zone: HorizontalZone;
  areaRatio: number;
  timestampMs: number;
}

export interface CoordinatedTier1Action {
  vibratePattern: number[] | null;
  spokenText: string;
  delivery: 'companion_cue' | 'tts_interrupt' | 'tts_normal' | 'silent';
  cueText?: string;
}

const HIGH_RISK_CLASSES = new Set([
  'car',
  'truck',
  'bus',
  'motorcycle',
  'bicycle',
  'train',
]);

const RELEVANT_OBSTACLE_CLASSES = new Set([
  'person',
  'bicycle',
  'car',
  'motorcycle',
  'bus',
  'truck',
  'train',
  'traffic light',
  'fire hydrant',
  'stop sign',
  'parking meter',
  'bench',
  'bird',
  'cat',
  'dog',
  'backpack',
  'umbrella',
  'handbag',
  'suitcase',
  'sports ball',
  'skateboard',
  'bottle',
  'chair',
  'couch',
  'potted plant',
  'bed',
  'dining table',
  'toilet',
  'tv',
  'laptop',
  'refrigerator',
]);

const PRIORITY_RANK: Record<SafetyPriority, number> = {
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
  UNCERTAIN: 0,
};

const HIGH_COOLDOWN_MS = 4_500;
const MEDIUM_COOLDOWN_MS = 8_500;
const HISTORY_WINDOW_MS = 1_600;

export function classifyHorizontalZone(centerXNormalized: number): HorizontalZone {
  if (centerXNormalized < 0.36) return 'left';
  if (centerXNormalized > 0.64) return 'right';
  return 'center';
}

export function classifyProximity(
  areaRatio: number,
  bottomYNormalized: number,
  isVehicle: boolean
): RelativeProximity {
  if (
    areaRatio >= 0.16 ||
    (bottomYNormalized >= 0.86 && areaRatio >= 0.045) ||
    (isVehicle && areaRatio >= 0.09)
  ) {
    return 'near';
  }
  if (areaRatio >= 0.045 || bottomYNormalized >= 0.68) {
    return 'mid';
  }
  return 'far';
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function normalizeBox(
  bbox: [number, number, number, number],
  frameWidth: number,
  frameHeight: number
): NormalizedBox {
  const safeW = Math.max(1, frameWidth);
  const safeH = Math.max(1, frameHeight);
  const x = clamp01(bbox[0] / safeW);
  const y = clamp01(bbox[1] / safeH);
  const width = clamp01(Math.min(1 - x, Math.max(0, bbox[2]) / safeW));
  const height = clamp01(Math.min(1 - y, Math.max(0, bbox[3]) / safeH));
  return { x, y, width, height };
}

/**
 * Scores raw COCO-SSD object detections for walking safety, mapping each obstacle
 * to a horizontal frame zone, relative proximity, and approach growth rate.
 */
export function scoreDetectionsWithHistory(params: {
  rawDetections: ReadonlyArray<RawCocoDetection>;
  frameWidth: number;
  frameHeight: number;
  prevSnapshot?: ReadonlyArray<RadarHistoryEntry>;
  nowMs: number;
  minScore?: number;
}): {
  detections: ObstacleDetection[];
  nextSnapshot: RadarHistoryEntry[];
} {
  const {
    rawDetections,
    frameWidth,
    frameHeight,
    prevSnapshot = [],
    nowMs,
    minScore = 0.5,
  } = params;

  const detections: ObstacleDetection[] = [];
  const nextSnapshot: RadarHistoryEntry[] = [];

  for (let idx = 0; idx < rawDetections.length; idx++) {
    const raw = rawDetections[idx];
    const label = (raw.class || '').trim().toLowerCase();
    if (!label || raw.score < minScore) continue;
    if (!RELEVANT_OBSTACLE_CLASSES.has(label) && raw.score < 0.62) continue;

    const box = normalizeBox(raw.bbox, frameWidth, frameHeight);
    const areaRatio = box.width * box.height;
    if (areaRatio < 0.004) continue;

    const centerX = box.x + box.width / 2;
    const bottomY = box.y + box.height;
    const zone = classifyHorizontalZone(centerX);
    const isVehicle = HIGH_RISK_CLASSES.has(label);
    const proximity = classifyProximity(areaRatio, bottomY, isVehicle);

    const prevMatch = prevSnapshot.find(
      (entry) =>
        entry.label === label &&
        (entry.zone === zone || entry.zone === 'center' || zone === 'center') &&
        nowMs - entry.timestampMs <= HISTORY_WINDOW_MS
    );

    const approaching = Boolean(
      prevMatch &&
        prevMatch.areaRatio > 0 &&
        areaRatio >= prevMatch.areaRatio * 1.18 &&
        areaRatio - prevMatch.areaRatio >= 0.015
    );

    let priority: SafetyPriority = 'LOW';
    if (
      (zone === 'center' && (proximity === 'near' || approaching)) ||
      (isVehicle && proximity !== 'far') ||
      (approaching && proximity === 'near')
    ) {
      priority = 'HIGH';
    } else if (
      (zone === 'center' && proximity === 'mid') ||
      proximity === 'near' ||
      (zone !== 'center' && proximity === 'mid') ||
      approaching
    ) {
      priority = 'MEDIUM';
    }

    detections.push({
      id: `${label}-${zone}-${idx}`,
      label,
      score: raw.score,
      box,
      zone,
      proximity,
      areaRatio,
      approaching,
      priority,
    });

    nextSnapshot.push({
      label,
      zone,
      areaRatio,
      timestampMs: nowMs,
    });
  }

  detections.sort((a, b) => {
    const pDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
    if (pDiff !== 0) return pDiff;
    if (a.approaching !== b.approaching) return a.approaching ? -1 : 1;
    return b.areaRatio - a.areaRatio;
  });

  return { detections, nextSnapshot };
}

function capitalize(word: string): string {
  if (!word) return '';
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * Generates crisp spoken directional warnings (no stereo chimes, no fabricated distances).
 */
export function formatObstacleWarning(detection: ObstacleDetection): string {
  const { label, zone, approaching, priority } = detection;
  if (zone === 'center') {
    if (approaching) {
      return `Caution: ${label} approaching center`;
    }
    return priority === 'HIGH'
      ? `Caution: ${label} directly ahead`
      : `${capitalize(label)} ahead in center`;
  }

  if (approaching) {
    return `Caution: ${label} approaching on your ${zone}`;
  }
  return priority === 'HIGH'
    ? `Caution: ${label} close on your ${zone}`
    : `${capitalize(label)} on your ${zone}`;
}

export function selectHapticPattern(priority: SafetyPriority): number[] | null {
  if (priority === 'HIGH') return [180, 80, 180];
  if (priority === 'MEDIUM') return [120];
  return null;
}

/**
 * Picks the highest-severity alertable obstacle outside per-object/zone cooldowns.
 */
export function selectAlertableObstacle(params: {
  detections: ReadonlyArray<ObstacleDetection>;
  cooldownMap: Map<string, number>;
  nowMs: number;
}): ObstacleDetection | null {
  const { detections, cooldownMap, nowMs } = params;

  for (const det of detections) {
    if (det.priority !== 'HIGH' && det.priority !== 'MEDIUM') {
      continue;
    }
    const key = `${det.label}:${det.zone}`;
    const lastAlertAt = cooldownMap.get(key);
    const cooldownMs = det.priority === 'HIGH' ? HIGH_COOLDOWN_MS : MEDIUM_COOLDOWN_MS;
    if (lastAlertAt === undefined || nowMs - lastAlertAt >= cooldownMs) {
      cooldownMap.set(key, nowMs);
      return det;
    }
  }

  return null;
}

/**
 * Pure coordinator between Tier-1 local obstacle warnings and Tier-2 Live Companion audio
 * so two voices never talk over each other simultaneously.
 */
export function coordinateTier1Alert(params: {
  detection: ObstacleDetection;
  companionConnected: boolean;
  isModelSpeaking: boolean;
  voiceOutputEnabled: boolean;
  hapticFeedbackEnabled: boolean;
}): CoordinatedTier1Action {
  const {
    detection,
    companionConnected,
    isModelSpeaking,
    voiceOutputEnabled,
    hapticFeedbackEnabled,
  } = params;

  const spokenText = formatObstacleWarning(detection);
  const vibratePattern = hapticFeedbackEnabled
    ? selectHapticPattern(detection.priority)
    : null;

  if (companionConnected && isModelSpeaking) {
    return {
      vibratePattern,
      spokenText,
      delivery: 'companion_cue',
      cueText: `[LOCAL RADAR HAZARD] ${spokenText}. Warn the user immediately in under 10 words.`,
    };
  }

  if (voiceOutputEnabled) {
    return {
      vibratePattern,
      spokenText,
      delivery: detection.priority === 'HIGH' ? 'tts_interrupt' : 'tts_normal',
    };
  }

  return {
    vibratePattern,
    spokenText,
    delivery: 'silent',
  };
}

export interface ObjectCoverTransform {
  offsetX: number;
  offsetY: number;
  renderedWidth: number;
  renderedHeight: number;
}

/**
 * Computes rendered media geometry inside an `object-cover` viewport container
 * so normalized [0..1] detection boxes align precisely with the displayed video/image.
 */
export function computeObjectCoverTransform(
  containerWidth: number,
  containerHeight: number,
  mediaWidth: number,
  mediaHeight: number
): ObjectCoverTransform {
  if (containerWidth <= 0 || containerHeight <= 0 || mediaWidth <= 0 || mediaHeight <= 0) {
    return {
      offsetX: 0,
      offsetY: 0,
      renderedWidth: Math.max(0, containerWidth),
      renderedHeight: Math.max(0, containerHeight),
    };
  }

  const containerAspect = containerWidth / containerHeight;
  const mediaAspect = mediaWidth / mediaHeight;

  if (mediaAspect > containerAspect) {
    const renderedHeight = containerHeight;
    const renderedWidth = containerHeight * mediaAspect;
    return {
      offsetX: (containerWidth - renderedWidth) / 2,
      offsetY: 0,
      renderedWidth,
      renderedHeight,
    };
  }

  const renderedWidth = containerWidth;
  const renderedHeight = containerWidth / mediaAspect;
  return {
    offsetX: 0,
    offsetY: (containerHeight - renderedHeight) / 2,
    renderedWidth,
    renderedHeight,
  };
}
