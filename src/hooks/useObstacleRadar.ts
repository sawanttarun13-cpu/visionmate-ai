import { useCallback, useEffect, useRef, useState } from 'react';
import type { ObjectDetection } from '@tensorflow-models/coco-ssd';
import type {
  CapturedFrame,
  DetectorStatus,
  ObstacleDetection,
  SafetyPriority,
} from '../types/vision';
import {
  detectObstaclesOnElement,
  loadObstacleDetector,
} from '../services/obstacleDetectorService';
import {
  coordinateTier1Alert,
  scoreDetectionsWithHistory,
  selectAlertableObstacle,
  type RadarHistoryEntry,
} from '../utils/obstacleRadar';

export interface UseObstacleRadarOptions {
  enabled: boolean;
  isLiveStreamActive: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  companionConnected: boolean;
  isModelSpeaking: boolean;
  voiceOutputEnabled: boolean;
  hapticFeedbackEnabled: boolean;
  onSpeakWarning: (text: string, interrupt: boolean) => void;
  onInjectCompanionCue: (cueText: string) => void;
  onRadarAlertEvent?: (spokenText: string, priority: SafetyPriority) => void;
  onAnnounce?: (message: string, priority?: 'polite' | 'assertive') => void;
}

function triggerHaptic(pattern: number[] | null): void {
  if (!pattern || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore vibration restrictions on unsupported hardware
  }
}

export function useObstacleRadar({
  enabled,
  isLiveStreamActive,
  videoRef,
  companionConnected,
  isModelSpeaking,
  voiceOutputEnabled,
  hapticFeedbackEnabled,
  onSpeakWarning,
  onInjectCompanionCue,
  onRadarAlertEvent,
  onAnnounce,
}: UseObstacleRadarOptions) {
  const [detectorStatus, setDetectorStatus] = useState<DetectorStatus>('idle');
  const [detectorError, setDetectorError] = useState<string | null>(null);
  const [detections, setDetections] = useState<ObstacleDetection[]>([]);
  const [totalDetectionCycles, setTotalDetectionCycles] = useState(0);
  const [lastWarning, setLastWarning] = useState<{
    text: string;
    priority: SafetyPriority;
    timestamp: string;
  } | null>(null);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [mediaDimensions, setMediaDimensions] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const modelRef = useRef<ObjectDetection | null>(null);
  const loopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isInferringRef = useRef(false);
  const mountedRef = useRef(true);
  const prevHistoryRef = useRef<RadarHistoryEntry[]>([]);
  const cooldownMapRef = useRef<Map<string, number>>(new Map());

  // Always-fresh refs so async RAF/timer loops never read stale React closures
  const enabledRef = useRef(enabled);
  const streamActiveRef = useRef(isLiveStreamActive);
  const companionConnectedRef = useRef(companionConnected);
  const isModelSpeakingRef = useRef(isModelSpeaking);
  const voiceEnabledRef = useRef(voiceOutputEnabled);
  const hapticEnabledRef = useRef(hapticFeedbackEnabled);
  const onSpeakWarningRef = useRef(onSpeakWarning);
  const onInjectCueRef = useRef(onInjectCompanionCue);
  const onRadarAlertEventRef = useRef(onRadarAlertEvent);
  const onAnnounceRef = useRef(onAnnounce);

  useEffect(() => {
    enabledRef.current = enabled;
    streamActiveRef.current = isLiveStreamActive;
    companionConnectedRef.current = companionConnected;
    isModelSpeakingRef.current = isModelSpeaking;
    voiceEnabledRef.current = voiceOutputEnabled;
    hapticEnabledRef.current = hapticFeedbackEnabled;
    onSpeakWarningRef.current = onSpeakWarning;
    onInjectCueRef.current = onInjectCompanionCue;
    onRadarAlertEventRef.current = onRadarAlertEvent;
    onAnnounceRef.current = onAnnounce;
  }, [
    enabled,
    isLiveStreamActive,
    companionConnected,
    isModelSpeaking,
    voiceOutputEnabled,
    hapticFeedbackEnabled,
    onSpeakWarning,
    onInjectCompanionCue,
    onRadarAlertEvent,
    onAnnounce,
  ]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (loopTimerRef.current) {
        clearTimeout(loopTimerRef.current);
        loopTimerRef.current = null;
      }
    };
  }, []);

  const ensureDetectorLoaded = useCallback(async (): Promise<ObjectDetection | null> => {
    if (modelRef.current) {
      setDetectorStatus('ready');
      return modelRef.current;
    }

    setDetectorStatus('loading');
    setDetectorError(null);
    try {
      const model = await loadObstacleDetector();
      if (!mountedRef.current) return null;
      modelRef.current = model;
      setDetectorStatus('ready');
      return model;
    } catch (err) {
      if (!mountedRef.current) return null;
      const msg =
        err instanceof Error
          ? `On-device obstacle radar unavailable: ${err.message}`
          : 'On-device obstacle radar could not load in this browser.';
      setDetectorStatus('unavailable');
      setDetectorError(msg);
      return null;
    }
  }, []);

  const dispatchAlertForDetections = useCallback(
    (scoredDetections: ReadonlyArray<ObstacleDetection>, nowMs: number) => {
      const alertTarget = selectAlertableObstacle({
        detections: scoredDetections,
        cooldownMap: cooldownMapRef.current,
        nowMs,
      });

      if (!alertTarget) return;

      const action = coordinateTier1Alert({
        detection: alertTarget,
        companionConnected: companionConnectedRef.current,
        isModelSpeaking: isModelSpeakingRef.current,
        voiceOutputEnabled: voiceEnabledRef.current,
        hapticFeedbackEnabled: hapticEnabledRef.current,
      });

      triggerHaptic(action.vibratePattern);

      setLastWarning({
        text: action.spokenText,
        priority: alertTarget.priority,
        timestamp: new Date().toISOString(),
      });
      onRadarAlertEventRef.current?.(action.spokenText, alertTarget.priority);
      onAnnounceRef.current?.(
        action.spokenText,
        alertTarget.priority === 'HIGH' ? 'assertive' : 'polite'
      );

      if (action.delivery === 'companion_cue' && action.cueText) {
        onInjectCueRef.current(action.cueText);
      } else if (action.delivery === 'tts_interrupt') {
        onSpeakWarningRef.current(action.spokenText, true);
      } else if (action.delivery === 'tts_normal') {
        onSpeakWarningRef.current(action.spokenText, false);
      }
    },
    []
  );

  const clearDetections = useCallback(() => {
    setDetections([]);
    setLastWarning(null);
    prevHistoryRef.current = [];
  }, []);

  // Continuous local ~5 FPS detection loop while live camera stream + Local Radar are enabled
  useEffect(() => {
    if (!enabled || !isLiveStreamActive) {
      if (loopTimerRef.current) {
        clearTimeout(loopTimerRef.current);
        loopTimerRef.current = null;
      }
      if (!enabled) {
        setDetections([]);
      }
      return;
    }

    let cancelled = false;

    const tick = async () => {
      if (cancelled || !mountedRef.current || !enabledRef.current || !streamActiveRef.current) {
        return;
      }

      const model = await ensureDetectorLoaded();
      if (!model || cancelled || !mountedRef.current) {
        return;
      }

      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
        loopTimerRef.current = setTimeout(() => {
          void tick();
        }, 250);
        return;
      }

      if (!isInferringRef.current) {
        isInferringRef.current = true;
        const t0 = performance.now();
        try {
          const raw = await detectObstaclesOnElement(model, video, 12, 0.48);
          const elapsed = Math.round(performance.now() - t0);
          if (!cancelled && mountedRef.current && enabledRef.current) {
            const nowMs = Date.now();
            const scored = scoreDetectionsWithHistory({
              rawDetections: raw,
              frameWidth: video.videoWidth,
              frameHeight: video.videoHeight,
              prevSnapshot: prevHistoryRef.current,
              nowMs,
              minScore: 0.48,
            });
            prevHistoryRef.current = scored.nextSnapshot;
            setMediaDimensions({ width: video.videoWidth, height: video.videoHeight });
            setDetections(scored.detections);
            setLastLatencyMs(elapsed);
            setTotalDetectionCycles((prev) => prev + 1);
            dispatchAlertForDetections(scored.detections, nowMs);
          }
        } catch {
          // Skip transient frame read errors during camera switch/stop
        } finally {
          isInferringRef.current = false;
        }
      }

      if (!cancelled && mountedRef.current && enabledRef.current && streamActiveRef.current) {
        loopTimerRef.current = setTimeout(() => {
          void tick();
        }, 200);
      }
    };

    void tick();

    return () => {
      cancelled = true;
      if (loopTimerRef.current) {
        clearTimeout(loopTimerRef.current);
        loopTimerRef.current = null;
      }
    };
  }, [enabled, isLiveStreamActive, videoRef, ensureDetectorLoaded, dispatchAlertForDetections]);

  /**
   * Runs one-shot on-device local obstacle detection on a captured or sample Test Scene image,
   * enabling camera-free evaluation of Tier-1 bounding boxes, zones, and spoken warnings.
   */
  const scanImageFrame = useCallback(
    async (frame: CapturedFrame): Promise<ObstacleDetection[]> => {
      const model = await ensureDetectorLoaded();
      if (!model) return [];

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Could not decode photo for local radar scan.'));
        image.src = frame.dataUrl;
      });

      const t0 = performance.now();
      const raw = await detectObstaclesOnElement(model, img, 15, 0.45);
      const elapsed = Math.round(performance.now() - t0);
      const width = img.naturalWidth || img.width || 640;
      const height = img.naturalHeight || img.height || 480;

      const nowMs = Date.now();
      const scored = scoreDetectionsWithHistory({
        rawDetections: raw,
        frameWidth: width,
        frameHeight: height,
        prevSnapshot: [],
        nowMs,
        minScore: 0.45,
      });

      if (!mountedRef.current) return scored.detections;

      setMediaDimensions({ width, height });
      setDetections(scored.detections);
      setLastLatencyMs(elapsed);
      setTotalDetectionCycles((prev) => prev + 1);

      if (scored.detections.length > 0) {
        // Clear cooldown for explicit manual scan so the user always hears feedback
        cooldownMapRef.current.clear();
        const top = scored.detections[0];
        const action = coordinateTier1Alert({
          detection: top,
          companionConnected: companionConnectedRef.current,
          isModelSpeaking: isModelSpeakingRef.current,
          voiceOutputEnabled: voiceEnabledRef.current,
          hapticFeedbackEnabled: hapticEnabledRef.current,
        });
        triggerHaptic(action.vibratePattern);
        setLastWarning({
          text: action.spokenText,
          priority: top.priority,
          timestamp: new Date().toISOString(),
        });
        onRadarAlertEventRef.current?.(action.spokenText, top.priority);
        onAnnounceRef.current?.(action.spokenText, 'assertive');
        if (action.delivery === 'companion_cue' && action.cueText) {
          onInjectCueRef.current(action.cueText);
        } else if (action.delivery === 'tts_interrupt' || action.delivery === 'tts_normal') {
          onSpeakWarningRef.current(action.spokenText, true);
        }
      } else {
        const clearMsg = 'Local radar found no common obstacles in this photo.';
        setLastWarning({
          text: clearMsg,
          priority: 'LOW',
          timestamp: new Date().toISOString(),
        });
        onAnnounceRef.current?.(clearMsg, 'polite');
        if (voiceEnabledRef.current && !isModelSpeakingRef.current) {
          onSpeakWarningRef.current(clearMsg, false);
        }
      }

      return scored.detections;
    },
    [ensureDetectorLoaded]
  );

  return {
    detectorStatus,
    detectorError,
    detections,
    totalDetectionCycles,
    lastWarning,
    lastLatencyMs,
    mediaDimensions,
    ensureDetectorLoaded,
    scanImageFrame,
    clearDetections,
  };
}
