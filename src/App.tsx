import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DETAIL_LEVEL_LABELS,
  FEATURE_MODE_LABELS,
  type AnalysisResult,
  type AppStatus,
  type CapturedFrame,
  type ConversationTurn,
  type FeatureMode,
  type HistoryItem,
  type NavTab,
  type SampleScene,
  type SceneDetailLevel,
  type UserSettings,
} from './types/vision';
import {
  clearStoredHistory,
  loadHistory,
  loadSettings,
  saveHistory,
  saveSettings,
} from './services/storageService';
import { analyzeImageWithGemini, VisionApiError } from './services/geminiService';
import { playHazardAlertTone } from './services/speechService';
import { createHistoryEntry } from './utils/validators';
import { parseVoiceCommand } from './utils/voiceCommands';
import {
  decideLiveWalkSpeech,
  type LiveWalkSpeechState,
} from './utils/liveWalkScheduler';
import { shouldSkipUnchangedLiveFrame } from './utils/frameDiff';
import { SAMPLE_SCENES } from './data/sampleScenes';
import { useCamera } from './hooks/useCamera';
import { useLiveCompanion } from './hooks/useLiveCompanion';
import { useObstacleRadar } from './hooks/useObstacleRadar';
import { useSpeechSynthesis } from './hooks/useSpeechSynthesis';
import { useSpeechRecognition } from './hooks/useSpeechRecognition';
import { BottomNavigation, TopHeader } from './components/BottomNavigation';
import { EmergencyModal } from './components/EmergencyModal';
import { Home } from './pages/Home';
import { Explore } from './pages/Explore';
import { History } from './pages/History';
import { Settings } from './pages/Settings';

interface LastRequestContext {
  mode: FeatureMode;
  detailLevel?: SceneDetailLevel;
  question?: string;
  targetObject?: string;
  frame?: CapturedFrame;
}

// Simulated walking sequence prioritizes starting in a room, encountering hallway hazards, then approaching a sign
const SIMULATED_WALK_SCENES: ReadonlyArray<SampleScene> = [
  SAMPLE_SCENES[0], // Living Room
  SAMPLE_SCENES[2], // Hallway Steps & Obstacles (HIGH alert!)
  SAMPLE_SCENES[1], // Cafe Counter Menu Sign
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const [history, setHistory] = useState<HistoryItem[]>(() => loadHistory());

  const [activeMode, setActiveMode] = useState<FeatureMode>('live_walk');
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [conversation, setConversation] = useState<ConversationTurn[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [showFindObjectPanel, setShowFindObjectPanel] = useState(false);
  const [findObjectQuery, setFindObjectQuery] = useState('');
  const [emergencyOpen, setEmergencyOpen] = useState(false);

  // Continuous Live Walking Mode state
  const [isLiveWalking, setIsLiveWalking] = useState(false);
  const [isSimulatedWalk, setIsSimulatedWalk] = useState(false);
  const [framesScanned, setFramesScanned] = useState(0);
  const [liveDecisionNote, setLiveDecisionNote] = useState<string | null>(null);

  const [politeAnnouncement, setPoliteAnnouncement] = useState('');
  const [assertiveAnnouncement, setAssertiveAnnouncement] = useState('');

  const lastRequestRef = useRef<LastRequestContext | null>(null);
  const inFlightAbortRef = useRef<AbortController | null>(null);
  const previousFrameTimestampRef = useRef<string | null>(null);

  // Refs for clean async live walking loop without stale closures
  const liveWalkActiveRef = useRef(false);
  const simulatedWalkRef = useRef(false);
  const simulatedIndexRef = useRef(0);
  const liveLoopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const livePreviousSummaryRef = useRef<string | undefined>(undefined);
  const lastAnalyzedLumaRef = useRef<Uint8Array | null>(null);
  const lastAnalyzedAtRef = useRef<number>(0);
  const consecutiveLiveErrorsRef = useRef<number>(0);
  const liveSpeechStateRef = useRef<LiveWalkSpeechState>({
    lastSpokenAt: 0,
    lastSpokenText: '',
    lastAmbientSpokenAt: 0,
  });
  const settingsRef = useRef(settings);
  const isSpeakingRef = useRef(false);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const announce = useCallback((message: string, priority: 'polite' | 'assertive' = 'polite') => {
    if (priority === 'assertive') {
      setAssertiveAnnouncement('');
      setTimeout(() => setAssertiveAnnouncement(message), 15);
    } else {
      setPoliteAnnouncement('');
      setTimeout(() => setPoliteAnnouncement(message), 15);
    }
  }, []);

  // Apply accessibility preferences (Large Text & Reduced Motion) to document root
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('large-text', settings.largeTextMode);
    root.classList.toggle('reduced-motion', settings.reducedMotion);
  }, [settings.largeTextMode, settings.reducedMotion]);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const speech = useSpeechSynthesis({
    enabled: settings.voiceOutputEnabled,
    rate: settings.speechRate,
    voiceUri: settings.preferredVoiceUri,
  });

  useEffect(() => {
    isSpeakingRef.current = speech.isSpeaking;
  }, [speech.isSpeaking]);

  const camera = useCamera({
    initialFacingMode: settings.preferredCamera,
    onAnnounce: (msg) => announce(msg, 'polite'),
  });

  const liveCompanion = useLiveCompanion({
    voiceName: settings.companionVoiceName,
    alertsOnly: settings.liveAlertsOnly,
    videoRef: camera.videoRef,
    capturedFrame: camera.capturedFrame,
    sampleLiveFrame: camera.sampleLiveFrame,
    onAnnounce: announce,
  });

  const isStreamingVisionActive =
    camera.isActive &&
    !camera.capturedFrame &&
    (liveCompanion.isCompanionActive || isLiveWalking);

  const obstacleRadar = useObstacleRadar({
    enabled: settings.localRadarEnabled,
    isLiveStreamActive: isStreamingVisionActive,
    videoRef: camera.videoRef,
    companionConnected: liveCompanion.isCompanionConnected,
    isModelSpeaking: liveCompanion.isModelSpeaking,
    voiceOutputEnabled: settings.voiceOutputEnabled,
    hapticFeedbackEnabled: settings.hapticFeedbackEnabled,
    onSpeakWarning: (text, interrupt) => {
      speech.speak(text, interrupt);
    },
    onInjectCompanionCue: (cueText) => {
      liveCompanion.sendTextMessage(cueText, 'radar');
    },
    onRadarAlertEvent: (spokenText) => {
      if (liveCompanion.isCompanionConnected && !liveCompanion.isModelSpeaking) {
        liveCompanion.recordRadarTranscript(spokenText);
      }
    },
    onAnnounce: announce,
  });

  const stopLiveWalking = useCallback(
    (announceStop = true) => {
      liveWalkActiveRef.current = false;
      simulatedWalkRef.current = false;
      if (liveLoopTimerRef.current) {
        clearTimeout(liveLoopTimerRef.current);
        liveLoopTimerRef.current = null;
      }
      inFlightAbortRef.current?.abort();
      setIsLiveWalking(false);
      setIsSimulatedWalk(false);
      setIsAnalyzing(false);
      if (announceStop) {
        announce('Live walking mode stopped.', 'polite');
      }
    },
    [announce]
  );

  const { clearDetections } = obstacleRadar;
  const {
    isCompanionActive: companionActive,
    stopCompanion: stopCompanionSession,
  } = liveCompanion;
  const { isActive: isCameraActive, stopCamera } = camera;

  // Reset conversation thread, radar boxes, and stale result whenever a brand new manual frame is captured or loaded
  useEffect(() => {
    const nextStamp = camera.capturedFrame?.capturedAt ?? null;
    if (nextStamp !== previousFrameTimestampRef.current) {
      previousFrameTimestampRef.current = nextStamp;
      if (!liveWalkActiveRef.current && !companionActive) {
        setConversation([]);
        setAnalysisError(null);
        setResult(null);
        clearDetections();
      }
    }
  }, [camera.capturedFrame, clearDetections, companionActive]);

  // Stop live companion, live walking, and live camera stream automatically when leaving Home
  useEffect(() => {
    if (activeTab !== 'home') {
      if (companionActive) {
        stopCompanionSession(false);
      }
      if (liveWalkActiveRef.current) {
        stopLiveWalking(false);
      }
      if (isCameraActive) {
        stopCamera(false);
      }
    }
  }, [activeTab, companionActive, isCameraActive, stopCamera, stopCompanionSession, stopLiveWalking]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      liveWalkActiveRef.current = false;
      if (liveLoopTimerRef.current) {
        clearTimeout(liveLoopTimerRef.current);
      }
      inFlightAbortRef.current?.abort();
    };
  }, []);

  const scheduleNextLiveTick = useCallback((fn: () => void, delayMs: number) => {
    if (!liveWalkActiveRef.current) return;
    if (liveLoopTimerRef.current) {
      clearTimeout(liveLoopTimerRef.current);
    }
    liveLoopTimerRef.current = setTimeout(() => {
      if (liveWalkActiveRef.current) {
        fn();
      }
    }, delayMs);
  }, []);

  const runLiveWalkTick = useCallback(async () => {
    if (!liveWalkActiveRef.current) return;

    let frame: CapturedFrame | null = null;

    if (simulatedWalkRef.current) {
      const scene =
        SIMULATED_WALK_SCENES[simulatedIndexRef.current % SIMULATED_WALK_SCENES.length];
      simulatedIndexRef.current += 1;
      frame = await camera.loadSampleScene(scene.imageUrl, `Live Walk: ${scene.title}`);
    } else {
      frame = camera.sampleLiveFrame();
      if (!frame) {
        // Video stream still warming up — check again shortly
        scheduleNextLiveTick(() => void runLiveWalkTick(), 500);
        return;
      }
    }

    if (!frame || !liveWalkActiveRef.current) {
      return;
    }

    // For real live camera feeds, skip calling the AI when the scene is visually static
    // to dramatically reduce API quota usage while keeping local motion checks responsive.
    if (
      !simulatedWalkRef.current &&
      shouldSkipUnchangedLiveFrame({
        prevSignature: lastAnalyzedLumaRef.current,
        nextSignature: frame.lumaSignature,
        msSinceLastAnalysis: Date.now() - lastAnalyzedAtRef.current,
      })
    ) {
      setLiveDecisionNote('Scene visually unchanged — saving AI checks until movement');
      scheduleNextLiveTick(() => void runLiveWalkTick(), 1500);
      return;
    }

    inFlightAbortRef.current?.abort();
    const controller = new AbortController();
    inFlightAbortRef.current = controller;

    setIsAnalyzing(true);
    setAnalysisError(null);

    const currentSettings = settingsRef.current;

    try {
      const analysis = await analyzeImageWithGemini(
        {
          imageBase64: frame.base64,
          mimeType: frame.mimeType,
          mode: 'live_walk',
          previousSummary: livePreviousSummaryRef.current,
          alertsOnly: currentSettings.liveAlertsOnly,
        },
        controller.signal
      );

      if (!liveWalkActiveRef.current) return;

      consecutiveLiveErrorsRef.current = 0;
      lastAnalyzedLumaRef.current = frame.lumaSignature ?? null;
      lastAnalyzedAtRef.current = Date.now();
      livePreviousSummaryRef.current = analysis.summary;
      setResult(analysis);
      setFramesScanned((prev) => prev + 1);
      setIsAnalyzing(false);

      const nowMs = Date.now();
      const decision = decideLiveWalkSpeech({
        result: analysis,
        alertsOnly: currentSettings.liveAlertsOnly,
        isCurrentlySpeaking: isSpeakingRef.current,
        nowMs,
        state: liveSpeechStateRef.current,
      });

      setLiveDecisionNote(decision.reason);

      if (decision.shouldSpeak) {
        liveSpeechStateRef.current = {
          lastSpokenAt: nowMs,
          lastSpokenText: analysis.speak_response,
          lastPriority: analysis.priority,
          lastAmbientSpokenAt:
            analysis.priority === 'LOW'
              ? nowMs
              : liveSpeechStateRef.current.lastAmbientSpokenAt,
        };

        if (decision.assertiveAnnounce) {
          announce(analysis.speak_response, 'assertive');
        } else {
          announce(analysis.speak_response, 'polite');
        }

        if (currentSettings.voiceOutputEnabled && currentSettings.autoSpeakResponses) {
          if (
            decision.playAlertTone &&
            currentSettings.liveAlertChimeEnabled &&
            (analysis.priority === 'HIGH' || analysis.priority === 'MEDIUM')
          ) {
            playHazardAlertTone(analysis.priority);
          }
          if (decision.interrupt) {
            speech.stop();
          }
          speech.speak(analysis.speak_response);
        }

        // Save meaningful spoken alerts and new scene orientations to History without spamming unchanged frames
        if (analysis.priority === 'HIGH' || analysis.priority === 'MEDIUM' || analysis.scene_changed) {
          const entry = createHistoryEntry({
            result: analysis,
            userQuestion:
              analysis.priority === 'HIGH' || analysis.priority === 'MEDIUM'
                ? `Live Walk Alert (${analysis.priority})`
                : 'Live Walk Surroundings',
            imageDataUrl: frame.dataUrl,
            saveImagesLocally: currentSettings.saveImagesLocally,
          });
          setHistory((prev) => {
            const updated = [entry, ...prev];
            saveHistory(updated);
            return updated;
          });
        }
      }

      scheduleNextLiveTick(
        () => void runLiveWalkTick(),
        settingsRef.current.liveWalkCadenceMs
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      if (!liveWalkActiveRef.current) return;

      consecutiveLiveErrorsRef.current += 1;
      const message =
        err instanceof Error
          ? err.message
          : 'Live walking check failed. Retrying shortly.';
      setIsAnalyzing(false);
      setAnalysisError(message);

      // Stop live walking cleanly on daily quota exhaustion or auth error instead of hammering the API
      if (
        err instanceof VisionApiError &&
        (err.code === 'QUOTA_EXHAUSTED' ||
          err.code === 'MISSING_API_KEY' ||
          err.code === 'AUTH_ERROR')
      ) {
        stopLiveWalking(false);
        setLiveDecisionNote('Live walking paused because AI quota or credentials need attention.');
        announce(message, 'assertive');
        if (settingsRef.current.voiceOutputEnabled && settingsRef.current.autoSpeakResponses) {
          speech.speak(message);
        }
        return;
      }

      // Respect temporary rate-limit retry delay gracefully
      if (err instanceof VisionApiError && err.code === 'RATE_LIMITED') {
        const waitSec = Math.min(60, Math.max(12, err.retryAfterSeconds ?? 20));
        setLiveDecisionNote(`Rate limit reached — retrying automatically in ${waitSec}s.`);
        if (consecutiveLiveErrorsRef.current === 1) {
          announce(`AI rate limit reached. Waiting ${waitSec} seconds before retrying.`, 'assertive');
        }
        scheduleNextLiveTick(() => void runLiveWalkTick(), waitSec * 1000);
        return;
      }

      if (consecutiveLiveErrorsRef.current >= 3) {
        stopLiveWalking(false);
        setLiveDecisionNote('Live walking paused after repeated connection errors.');
        announce(message, 'assertive');
        return;
      }

      announce(message, 'assertive');
      const backoffMs = Math.min(24_000, 6000 * consecutiveLiveErrorsRef.current);
      scheduleNextLiveTick(() => void runLiveWalkTick(), backoffMs);
    }
  }, [announce, camera, scheduleNextLiveTick, speech, stopLiveWalking]);

  const startLiveWalking = useCallback(async () => {
    setActiveTab('home');
    setActiveMode('live_walk');
    setShowFindObjectPanel(false);
    setAnalysisError(null);
    setLiveDecisionNote(null);

    // Clear any frozen single photo so live video shows continuously
    if (camera.capturedFrame) {
      camera.retake();
    }

    let streamReady = camera.isActive;
    if (!streamReady) {
      streamReady = await camera.startCamera();
    }

    if (!streamReady) {
      return;
    }

    livePreviousSummaryRef.current = undefined;
    lastAnalyzedLumaRef.current = null;
    lastAnalyzedAtRef.current = 0;
    consecutiveLiveErrorsRef.current = 0;
    liveSpeechStateRef.current = {
      lastSpokenAt: 0,
      lastSpokenText: '',
      lastAmbientSpokenAt: 0,
    };
    simulatedWalkRef.current = false;
    liveWalkActiveRef.current = true;
    setIsSimulatedWalk(false);
    setIsLiveWalking(true);
    setFramesScanned(0);

    const startMsg = settingsRef.current.liveAlertsOnly
      ? 'Live walking mode started. Prioritizing hazard alerts only.'
      : 'Live walking mode started. Prioritizing hazard alerts with brief surroundings updates.';
    announce(startMsg, 'polite');
    if (settingsRef.current.voiceOutputEnabled && settingsRef.current.autoSpeakResponses) {
      speech.speak(startMsg);
    }

    // Wait briefly for live video dimensions to settle, then start first tick
    scheduleNextLiveTick(() => void runLiveWalkTick(), 650);
  }, [announce, camera, runLiveWalkTick, scheduleNextLiveTick, speech]);

  const startLiveCompanion = useCallback(async () => {
    setActiveTab('home');
    setActiveMode('live_walk');
    setShowFindObjectPanel(false);
    setAnalysisError(null);
    updateSettings({ liveEngineMode: 'companion' });

    if (liveWalkActiveRef.current) {
      stopLiveWalking(false);
    }
    speech.stop();

    if (camera.capturedFrame) {
      camera.retake();
    }

    let streamReady = camera.isActive;
    if (!streamReady) {
      streamReady = await camera.startCamera();
    }
    if (!streamReady) {
      return;
    }

    if (settingsRef.current.localRadarEnabled) {
      void obstacleRadar.ensureDetectorLoaded();
    }

    await liveCompanion.startCompanion({ allowWithoutMic: true });
  }, [camera, liveCompanion, obstacleRadar, speech, stopLiveWalking, updateSettings]);

  const startCompanionWithScenes = useCallback(async () => {
    setActiveTab('home');
    setActiveMode('live_walk');
    setShowFindObjectPanel(false);
    setAnalysisError(null);
    updateSettings({ liveEngineMode: 'companion' });

    if (liveWalkActiveRef.current) {
      stopLiveWalking(false);
    }
    speech.stop();
    camera.clearError();

    const scene = SAMPLE_SCENES[2]; // Hallway Steps & Obstacles
    const frame = await camera.loadSampleScene(scene.imageUrl, scene.title);
    if (frame && settingsRef.current.localRadarEnabled) {
      void obstacleRadar.scanImageFrame(frame);
    }
    await liveCompanion.startCompanion({ allowWithoutMic: true });
  }, [camera, liveCompanion, obstacleRadar, speech, stopLiveWalking, updateSettings]);

  const startSimulatedWalk = useCallback(() => {
    setActiveTab('home');
    setActiveMode('live_walk');
    setShowFindObjectPanel(false);
    setAnalysisError(null);
    setLiveDecisionNote(null);

    if (camera.isActive) {
      camera.stopCamera(false);
    }

    livePreviousSummaryRef.current = undefined;
    lastAnalyzedLumaRef.current = null;
    lastAnalyzedAtRef.current = 0;
    consecutiveLiveErrorsRef.current = 0;
    liveSpeechStateRef.current = {
      lastSpokenAt: 0,
      lastSpokenText: '',
      lastAmbientSpokenAt: 0,
    };
    simulatedIndexRef.current = 0;
    simulatedWalkRef.current = true;
    liveWalkActiveRef.current = true;
    setIsSimulatedWalk(true);
    setIsLiveWalking(true);
    setFramesScanned(0);

    announce(
      'Simulated live walking stream started using test scenes. Prioritizing alerts.',
      'polite'
    );
    scheduleNextLiveTick(() => void runLiveWalkTick(), 150);
  }, [announce, camera, runLiveWalkTick, scheduleNextLiveTick]);

  const handleDetailLevelChange = useCallback(
    (level: SceneDetailLevel, speakConfirmation = false) => {
      updateSettings({ sceneDetailLevel: level });
      const msg = `Scene description detail set to ${DETAIL_LEVEL_LABELS[level]}.`;
      announce(msg, 'polite');
      if (speakConfirmation && settings.voiceOutputEnabled) {
        speech.speak(msg);
      }
    },
    [announce, settings.voiceOutputEnabled, speech, updateSettings]
  );

  const runAnalysis = useCallback(
    async (params: {
      mode: FeatureMode;
      detailLevel?: SceneDetailLevel;
      question?: string;
      targetObject?: string;
      frameOverride?: CapturedFrame;
    }) => {
      // Pause continuous live walking or live companion if user explicitly asks for an on-demand snapshot mode
      if (liveWalkActiveRef.current) {
        stopLiveWalking(false);
      }
      if (liveCompanion.isCompanionActive) {
        liveCompanion.stopCompanion(false);
      }

      if (isAnalyzing) {
        return;
      }

      const mode = params.mode;
      const detailLevel = params.detailLevel ?? settings.sceneDetailLevel;
      setActiveMode(mode);
      setAnalysisError(null);

      let frame: CapturedFrame | null = params.frameOverride ?? camera.capturedFrame;

      // If live camera is running with no frozen capture, grab a live snapshot without freezing the video!
      if (!frame && camera.isActive) {
        frame = camera.sampleLiveFrame() ?? camera.captureFrame();
      }

      if (!frame) {
        const guidance =
          'No image is ready yet. Start Live Walking, open your camera, upload a photo, or open Test Scenes first.';
        setAnalysisError(guidance);
        announce(guidance, 'assertive');
        if (settings.voiceOutputEnabled && settings.autoSpeakResponses) {
          speech.speak(guidance);
        }
        return;
      }

      if (mode === 'find_object' && !params.targetObject?.trim() && !params.question?.trim()) {
        setShowFindObjectPanel(true);
        announce('Enter or speak the object you would like VisionMate to locate.', 'polite');
        return;
      }

      inFlightAbortRef.current?.abort();
      const controller = new AbortController();
      inFlightAbortRef.current = controller;

      lastRequestRef.current = {
        mode,
        detailLevel,
        question: params.question,
        targetObject: params.targetObject,
        frame,
      };

      setIsAnalyzing(true);
      speech.stop();

      const startNotice =
        mode === 'scene_description'
          ? `Analyzing surroundings using ${DETAIL_LEVEL_LABELS[detailLevel]}.`
          : `Running ${FEATURE_MODE_LABELS[mode]}.`;
      announce(startNotice, 'polite');

      const userPromptLabel =
        params.question ||
        (mode === 'find_object' && params.targetObject
          ? `Find: ${params.targetObject}`
          : mode === 'scene_description'
          ? `Describe Surroundings (${DETAIL_LEVEL_LABELS[detailLevel]})`
          : FEATURE_MODE_LABELS[mode]);

      try {
        const analysis = await analyzeImageWithGemini(
          {
            imageBase64: frame.base64,
            mimeType: frame.mimeType,
            mode,
            detailLevel: mode === 'scene_description' ? detailLevel : undefined,
            question: params.question,
            targetObject: params.targetObject,
            conversationHistory:
              mode === 'voice_assistant' && conversation.length > 0
                ? conversation.map((t) => ({ role: t.role, text: t.text }))
                : undefined,
          },
          controller.signal
        );

        setResult(analysis);
        setIsAnalyzing(false);

        const nowIso = analysis.timestamp;
        setConversation((prev) => [
          ...prev,
          { role: 'user', text: userPromptLabel, timestamp: nowIso },
          { role: 'assistant', text: analysis.speak_response, timestamp: nowIso },
        ]);

        const newHistoryItem = createHistoryEntry({
          result: analysis,
          userQuestion: userPromptLabel,
          imageDataUrl: frame.dataUrl,
          saveImagesLocally: settings.saveImagesLocally,
        });

        setHistory((prev) => {
          const updated = [newHistoryItem, ...prev];
          saveHistory(updated);
          return updated;
        });

        if (analysis.mode === 'safety_scan' && analysis.priority === 'HIGH') {
          announce(`High priority safety alert. ${analysis.speak_response}`, 'assertive');
        } else {
          announce(`AI response ready. ${analysis.speak_response}`, 'polite');
        }

        if (settings.voiceOutputEnabled && settings.autoSpeakResponses) {
          speech.speak(analysis.speak_response);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to analyze this image right now. Please try again.';
        setIsAnalyzing(false);
        setAnalysisError(message);
        announce(`Error: ${message}`, 'assertive');
        if (settings.voiceOutputEnabled && settings.autoSpeakResponses) {
          speech.speak(message);
        }
      }
    },
    [
      announce,
      camera,
      conversation,
      isAnalyzing,
      settings.autoSpeakResponses,
      settings.saveImagesLocally,
      settings.sceneDetailLevel,
      settings.voiceOutputEnabled,
      speech,
      stopLiveWalking,
      liveCompanion,
    ]
  );

  const handleVoiceOrTextCommand = useCallback(
    (rawInput: string) => {
      const intent = parseVoiceCommand(rawInput);

      if (intent.type === 'live_walk_control') {
        if (intent.action === 'start') {
          if (settingsRef.current.liveEngineMode === 'companion') {
            void startLiveCompanion();
          } else {
            void startLiveWalking();
          }
        } else if (intent.action === 'stop') {
          if (liveCompanion.isCompanionActive) {
            liveCompanion.stopCompanion(true);
          }
          if (liveWalkActiveRef.current) {
            stopLiveWalking(true);
          }
        } else if (intent.action === 'alerts_only_on') {
          updateSettings({ liveAlertsOnly: true });
          liveCompanion.updateLiveAlertsOnly(true);
          const msg = 'Live walking switched to alerts only.';
          announce(msg, 'polite');
          if (settingsRef.current.voiceOutputEnabled && !liveCompanion.isCompanionConnected) {
            speech.speak(msg);
          }
        } else {
          updateSettings({ liveAlertsOnly: false });
          liveCompanion.updateLiveAlertsOnly(false);
          const msg = 'Live walking switched to prioritized alerts and brief surroundings.';
          announce(msg, 'polite');
          if (settingsRef.current.voiceOutputEnabled && !liveCompanion.isCompanionConnected) {
            speech.speak(msg);
          }
        }
        return;
      }

      if (intent.type === 'playback') {
        if (intent.action === 'stop') {
          speech.stop();
          announce('Speech stopped.', 'polite');
        } else if (result?.speak_response) {
          speech.speak(result.speak_response, true);
        } else {
          speech.repeat();
        }
        return;
      }

      if (liveCompanion.isCompanionConnected && intent.type === 'ask_question') {
        liveCompanion.sendTextMessage(intent.question, 'user');
        return;
      }

      if (intent.type === 'set_detail_level') {
        handleDetailLevelChange(intent.detailLevel, !intent.alsoDescribe);
        if (intent.alsoDescribe) {
          void runAnalysis({
            mode: 'scene_description',
            detailLevel: intent.detailLevel,
            question: intent.rawTranscript,
          });
        }
        return;
      }

      if (intent.type === 'run_mode') {
        if (intent.mode === 'find_object' && intent.targetObject) {
          setFindObjectQuery(intent.targetObject);
          setShowFindObjectPanel(true);
        }
        void runAnalysis({
          mode: intent.mode,
          detailLevel: intent.detailLevel,
          targetObject: intent.targetObject,
          question: intent.question,
        });
        return;
      }

      void runAnalysis({
        mode: 'voice_assistant',
        question: intent.question,
      });
    },
    [
      announce,
      handleDetailLevelChange,
      result?.speak_response,
      runAnalysis,
      speech,
      startLiveCompanion,
      startLiveWalking,
      stopLiveWalking,
      liveCompanion,
      updateSettings,
    ]
  );

  const recognition = useSpeechRecognition({
    onFinalTranscript: handleVoiceOrTextCommand,
    onAnnounce: (msg) => announce(msg, 'polite'),
  });

  const handleTrySampleScene = useCallback(
    async (scene: SampleScene) => {
      if (liveWalkActiveRef.current) {
        stopLiveWalking(false);
      }
      setActiveTab('home');
      const frame = await camera.loadSampleScene(scene.imageUrl, scene.title);
      if (!frame) return;

      if (scene.recommendedMode === 'find_object' && scene.suggestedTarget) {
        setFindObjectQuery(scene.suggestedTarget);
        setShowFindObjectPanel(true);
        void runAnalysis({
          mode: 'find_object',
          targetObject: scene.suggestedTarget,
          frameOverride: frame,
        });
        return;
      }

      void runAnalysis({
        mode: scene.recommendedMode,
        detailLevel: settings.sceneDetailLevel,
        frameOverride: frame,
      });
    },
    [camera, runAnalysis, settings.sceneDetailLevel, stopLiveWalking]
  );

  const handleLaunchModeFromExplore = useCallback(
    (mode: FeatureMode) => {
      if (mode === 'live_walk') {
        if (settingsRef.current.liveEngineMode === 'companion') {
          void startLiveCompanion();
        } else {
          void startLiveWalking();
        }
        return;
      }
      if (liveCompanion.isCompanionActive) {
        liveCompanion.stopCompanion(false);
      }
      if (liveWalkActiveRef.current) {
        stopLiveWalking(false);
      }
      setActiveMode(mode);
      setShowFindObjectPanel(mode === 'find_object');
      setActiveTab('home');
      announce(`Opened ${FEATURE_MODE_LABELS[mode]} mode on Home.`, 'polite');
    },
    [announce, liveCompanion, startLiveCompanion, startLiveWalking, stopLiveWalking]
  );

  const handleDeleteHistoryItem = useCallback(
    (id: string) => {
      setHistory((prev) => {
        const next = prev.filter((item) => item.id !== id);
        saveHistory(next);
        return next;
      });
      announce('History entry deleted.', 'polite');
    },
    [announce]
  );

  const handleClearHistory = useCallback(() => {
    setHistory([]);
    clearStoredHistory();
    announce('All local analysis history cleared.', 'polite');
  }, [announce]);

  const handleRetryLast = useCallback(() => {
    if (isLiveWalking) {
      void runLiveWalkTick();
      return;
    }
    const last = lastRequestRef.current;
    if (!last) return;
    void runAnalysis({
      mode: last.mode,
      detailLevel: last.detailLevel,
      question: last.question,
      targetObject: last.targetObject,
      frameOverride: last.frame,
    });
  }, [isLiveWalking, runAnalysis, runLiveWalkTick]);

  // Compute live authoritative application state
  const derivedStatus: AppStatus = (() => {
    if (liveCompanion.isCompanionActive) return 'live_companion';
    if (recognition.isListening) return 'listening';
    if (speech.isSpeaking) return 'speaking';
    if (isLiveWalking) return 'live_walking';
    if (isAnalyzing) return 'analyzing';
    if (camera.cameraError?.code === 'PERMISSION_DENIED') return 'permission_denied';
    if (analysisError || camera.cameraError || liveCompanion.sessionError) return 'error';
    if (camera.isInitializing) return 'camera_initializing';
    if (result) return 'response_ready';
    if (camera.capturedFrame) return 'image_captured';
    if (camera.isActive) return 'camera_active';
    return 'idle';
  })();

  const statusDetail = liveCompanion.isCompanionActive
    ? `${settings.companionVoiceName} · ${
        settings.liveAlertsOnly ? 'Alerts Only' : 'Alert-First + Q&A'
      }`
    : isLiveWalking
    ? settings.liveAlertsOnly
      ? 'Alerts Only'
      : 'Alerts First + Surroundings'
    : activeMode === 'scene_description'
    ? `Detail: ${DETAIL_LEVEL_LABELS[settings.sceneDetailLevel]}`
    : FEATURE_MODE_LABELS[activeMode];

  return (
    <div className="min-h-screen bg-[#0E1116] text-[#F8FAFC] flex flex-col">
      {/* Skip to main content link for keyboard & screen-reader users */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-xl focus:bg-teal-400 focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[#042F2E]"
      >
        Skip to main content
      </a>

      {/* Accessible screen-reader announcement live regions */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {politeAnnouncement}
      </div>
      <div className="sr-only" aria-live="assertive" aria-atomic="true">
        {assertiveAnnouncement}
      </div>

      <TopHeader
        activeTab={activeTab}
        historyCount={history.length}
        onSelectTab={setActiveTab}
        onOpenEmergency={() => setEmergencyOpen(true)}
      />

      <main
        id="main-content"
        className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 pt-5 pb-24 md:pb-12"
      >
        {activeTab === 'home' ? (
          <Home
            status={derivedStatus}
            statusDetail={statusDetail}
            activeMode={activeMode}
            detailLevel={settings.sceneDetailLevel}
            voiceOutputEnabled={settings.voiceOutputEnabled}
            liveEngineMode={settings.liveEngineMode}
            companionVoiceName={settings.companionVoiceName}
            companionState={liveCompanion.connectionState}
            isLiveCompanion={liveCompanion.isCompanionActive}
            isCompanionMicActive={liveCompanion.isMicActive}
            isCompanionMicMuted={liveCompanion.isMicMuted}
            companionMicError={liveCompanion.micError}
            companionError={liveCompanion.sessionError}
            isModelSpeaking={liveCompanion.isModelSpeaking}
            companionAudioLevel={liveCompanion.audioLevel}
            companionVideoFramesSent={liveCompanion.videoFramesSent}
            liveTranscripts={liveCompanion.transcripts}
            localRadarEnabled={settings.localRadarEnabled}
            localRadarOverlayVisible={settings.localRadarOverlayVisible}
            detectorStatus={obstacleRadar.detectorStatus}
            detectorError={obstacleRadar.detectorError}
            radarDetections={obstacleRadar.detections}
            radarMediaDimensions={obstacleRadar.mediaDimensions}
            radarLastWarning={obstacleRadar.lastWarning}
            lastRadarLatencyMs={obstacleRadar.lastLatencyMs}
            isLiveWalking={isLiveWalking}
            isSimulatedWalk={isSimulatedWalk}
            framesScanned={framesScanned}
            liveAlertsOnly={settings.liveAlertsOnly}
            liveWalkCadenceMs={settings.liveWalkCadenceMs}
            liveDecisionNote={liveDecisionNote}
            videoRef={camera.videoRef}
            cameraSupported={camera.supported}
            facingMode={camera.facingMode}
            isCameraInitializing={camera.isInitializing}
            isCameraActive={camera.isActive}
            capturedFrame={camera.capturedFrame}
            cameraError={camera.cameraError}
            result={result}
            conversation={conversation}
            isAnalyzing={isAnalyzing}
            analysisError={analysisError}
            isSpeaking={speech.isSpeaking}
            speechSupported={speech.supported}
            speechRecognitionSupported={recognition.supported}
            isListening={recognition.isListening}
            interimTranscript={recognition.interimTranscript}
            recognitionError={recognition.error}
            showFindObjectPanel={showFindObjectPanel}
            findObjectQuery={findObjectQuery}
            onFindObjectQueryChange={setFindObjectQuery}
            onDetailLevelChange={(level) => handleDetailLevelChange(level, false)}
            onToggleVoiceOutput={() => {
              const next = !settings.voiceOutputEnabled;
              updateSettings({ voiceOutputEnabled: next });
              announce(next ? 'Voice output enabled.' : 'Voice output muted.', 'polite');
            }}
            onChangeEngineMode={(mode) => {
              if (mode === 'snapshot' && liveCompanion.isCompanionActive) {
                liveCompanion.stopCompanion(false);
              } else if (mode === 'companion' && liveWalkActiveRef.current) {
                stopLiveWalking(false);
              }
              updateSettings({ liveEngineMode: mode });
              announce(
                mode === 'companion'
                  ? 'Switched to Live Companion streaming mode.'
                  : 'Switched to Low-Data Snapshot walking mode.',
                'polite'
              );
            }}
            onStartLiveCompanion={() => void startLiveCompanion()}
            onStartCompanionWithScenes={() => void startCompanionWithScenes()}
            onStopLiveCompanion={() => liveCompanion.stopCompanion(true)}
            onToggleCompanionMicMute={liveCompanion.toggleMicMute}
            onRetryCompanionMic={() => void liveCompanion.retryMicrophone()}
            onToggleLocalRadar={() => {
              const next = !settings.localRadarEnabled;
              updateSettings({ localRadarEnabled: next });
              if (!next) {
                obstacleRadar.clearDetections();
              }
              announce(
                next ? 'Fast on-device obstacle radar enabled.' : 'Fast on-device obstacle radar paused.',
                'polite'
              );
            }}
            onToggleOverlayVisible={() => {
              const next = !settings.localRadarOverlayVisible;
              updateSettings({ localRadarOverlayVisible: next });
            }}
            onScanPhotoWithRadar={() => {
              if (camera.capturedFrame) {
                void obstacleRadar.scanImageFrame(camera.capturedFrame);
              }
            }}
            onStartLiveWalk={() => void startLiveWalking()}
            onStopLiveWalk={() => stopLiveWalking(true)}
            onStartSimulatedWalk={startSimulatedWalk}
            onToggleLiveAlertsOnly={(alertsOnly) => {
              updateSettings({ liveAlertsOnly: alertsOnly });
              liveCompanion.updateLiveAlertsOnly(alertsOnly);
              announce(
                alertsOnly
                  ? 'Live walking set to Alerts Only.'
                  : 'Live walking set to Alerts plus brief surroundings.',
                'polite'
              );
            }}
            onChangeLiveCadence={(cadenceMs) => {
              updateSettings({ liveWalkCadenceMs: cadenceMs });
              announce(`Live scan pace set to ${(cadenceMs / 1000).toFixed(1)} seconds.`, 'polite');
            }}
            onStartCamera={() => void camera.startCamera()}
            onStopCamera={() => {
              if (liveCompanion.isCompanionActive) liveCompanion.stopCompanion(false);
              if (liveWalkActiveRef.current) stopLiveWalking(false);
              camera.stopCamera();
            }}
            onSwitchCamera={() => void camera.switchCamera()}
            onCapture={() => {
              if (liveCompanion.isCompanionActive) liveCompanion.stopCompanion(false);
              if (liveWalkActiveRef.current) stopLiveWalking(false);
              camera.captureFrame();
            }}
            onRetake={() => {
              if (liveCompanion.isCompanionActive) liveCompanion.stopCompanion(false);
              if (liveWalkActiveRef.current) stopLiveWalking(false);
              camera.retake();
              obstacleRadar.clearDetections();
              setResult(null);
              setAnalysisError(null);
            }}
            onUploadFile={(file) => {
              if (liveCompanion.isCompanionActive) liveCompanion.stopCompanion(false);
              if (liveWalkActiveRef.current) stopLiveWalking(false);
              void camera.loadFromFile(file);
            }}
            onSelectSample={(url, label) => {
              if (liveCompanion.isCompanionActive) liveCompanion.stopCompanion(false);
              if (liveWalkActiveRef.current) stopLiveWalking(false);
              void camera.loadSampleScene(url, label);
            }}
            onDescribeSurroundings={() => {
              setShowFindObjectPanel(false);
              if (!camera.capturedFrame && !camera.isActive) {
                void camera.startCamera();
                return;
              }
              void runAnalysis({
                mode: 'scene_description',
                detailLevel: settings.sceneDetailLevel,
              });
            }}
            onSafetyScan={() => {
              setShowFindObjectPanel(false);
              void runAnalysis({ mode: 'safety_scan' });
            }}
            onReadText={() => {
              setShowFindObjectPanel(false);
              void runAnalysis({ mode: 'read_text' });
            }}
            onOpenFindObject={() => {
              if (liveWalkActiveRef.current) stopLiveWalking(false);
              setActiveMode('find_object');
              setShowFindObjectPanel(true);
            }}
            onSubmitFindObject={(target) => {
              void runAnalysis({
                mode: 'find_object',
                targetObject: target,
              });
            }}
            onRepeatAudio={(text) => {
              if (text) {
                speech.speak(text, true);
              } else {
                speech.repeat();
              }
            }}
            onStopSpeaking={() => {
              speech.stop();
              liveCompanion.stopPlayback();
            }}
            onRetryLast={handleRetryLast}
            onStartListening={() => {
              speech.stop();
              recognition.startListening();
            }}
            onStopListening={recognition.stopListening}
            onVoiceOrTextCommand={handleVoiceOrTextCommand}
          />
        ) : null}

        {activeTab === 'explore' ? (
          <Explore
            detailLevel={settings.sceneDetailLevel}
            onDetailLevelChange={(level) => handleDetailLevelChange(level, false)}
            onLaunchMode={handleLaunchModeFromExplore}
            onTrySampleScene={(scene) => void handleTrySampleScene(scene)}
          />
        ) : null}

        {activeTab === 'history' ? (
          <History
            items={history}
            saveImagesLocally={settings.saveImagesLocally}
            isSpeaking={speech.isSpeaking}
            speechSupported={speech.supported}
            onRepeatText={(text) => speech.speak(text, true)}
            onStopSpeaking={() => {
              speech.stop();
              liveCompanion.stopPlayback();
            }}
            onDeleteItem={handleDeleteHistoryItem}
            onClearAll={handleClearHistory}
          />
        ) : null}

        {activeTab === 'settings' ? (
          <Settings
            settings={settings}
            voices={speech.voices}
            speechSupported={speech.supported}
            historyCount={history.length}
            onUpdateSettings={updateSettings}
            onTestVoice={() =>
              speech.speak(
                `VisionMate AI voice check. Live walking is set to ${
                  settings.liveAlertsOnly ? 'alerts only' : 'prioritized alerts and surroundings'
                }.`,
                true
              )
            }
            onClearHistory={handleClearHistory}
            onOpenEmergency={() => setEmergencyOpen(true)}
          />
        ) : null}
      </main>

      <BottomNavigation
        activeTab={activeTab}
        historyCount={history.length}
        onSelectTab={setActiveTab}
      />

      <EmergencyModal
        open={emergencyOpen}
        contact={settings.emergencyContact}
        onClose={() => setEmergencyOpen(false)}
        onOpenSettings={() => setActiveTab('settings')}
      />
    </div>
  );
}
