export type FeatureMode =
  | 'scene_description'
  | 'safety_scan'
  | 'read_text'
  | 'find_object'
  | 'voice_assistant'
  | 'live_walk';

export type SceneDetailLevel =
  | 'brief_summary'
  | 'detailed_description'
  | 'key_objects_only';

export type LiveWalkCadenceMs = 2500 | 4000 | 6000;

export type SafetyPriority = 'HIGH' | 'MEDIUM' | 'LOW' | 'UNCERTAIN';

export type LiveEngineMode = 'companion' | 'snapshot';

export type CompanionVoiceName = 'Zephyr' | 'Puck' | 'Charon' | 'Kore' | 'Fenrir';

export type LiveConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export type DetectorStatus = 'idle' | 'loading' | 'ready' | 'unavailable';

export type HorizontalZone = 'left' | 'center' | 'right';

export type RelativeProximity = 'near' | 'mid' | 'far';

export interface NormalizedBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ObstacleDetection {
  id: string;
  label: string;
  score: number;
  box: NormalizedBox;
  zone: HorizontalZone;
  proximity: RelativeProximity;
  areaRatio: number;
  approaching: boolean;
  priority: SafetyPriority;
}

export interface LiveTranscriptItem {
  id: string;
  role: 'user' | 'assistant' | 'radar';
  text: string;
  timestamp: string;
  isFinal?: boolean;
}

export type AppStatus =
  | 'idle'
  | 'camera_initializing'
  | 'camera_active'
  | 'live_companion'
  | 'live_walking'
  | 'image_captured'
  | 'analyzing'
  | 'listening'
  | 'speaking'
  | 'response_ready'
  | 'error'
  | 'permission_denied';

export type NavTab = 'home' | 'explore' | 'history' | 'settings';

export type CameraFacingMode = 'environment' | 'user';

export interface CapturedFrame {
  dataUrl: string;
  base64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  source: 'camera' | 'upload' | 'sample';
  label?: string;
  capturedAt: string;
  /** Lightweight client-only grayscale thumbnail for detecting visual movement without network calls */
  lumaSignature?: Uint8Array;
}

export interface ConversationTurn {
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

export interface AnalysisResult {
  id: string;
  mode: FeatureMode;
  detailLevel?: SceneDetailLevel;
  summary: string;
  observations: string[];
  potential_hazards: string[];
  priority?: SafetyPriority;
  scene_changed?: boolean;
  should_interrupt?: boolean;
  extracted_text?: string;
  object_found?: boolean;
  confidence_note: string;
  speak_response: string;
  userQuestion?: string;
  targetObject?: string;
  timestamp: string;
}

export interface HistoryItem {
  id: string;
  timestamp: string;
  mode: FeatureMode;
  detailLevel?: SceneDetailLevel;
  userQuestion: string;
  result: AnalysisResult;
  /** Stored ONLY if user explicitly opts in via Settings -> Save Captured Images */
  imageDataUrl?: string;
}

export interface EmergencyContact {
  name: string;
  phone: string;
  notes?: string;
}

export interface UserSettings {
  voiceOutputEnabled: boolean;
  autoSpeakResponses: boolean;
  speechRate: number;
  preferredVoiceUri: string;
  preferredCamera: CameraFacingMode;
  sceneDetailLevel: SceneDetailLevel;
  liveEngineMode: LiveEngineMode;
  companionVoiceName: CompanionVoiceName;
  localRadarEnabled: boolean;
  localRadarOverlayVisible: boolean;
  hapticFeedbackEnabled: boolean;
  liveAlertsOnly: boolean;
  liveWalkCadenceMs: LiveWalkCadenceMs;
  liveAlertChimeEnabled: boolean;
  saveImagesLocally: boolean;
  largeTextMode: boolean;
  reducedMotion: boolean;
  emergencyContact: EmergencyContact;
}

export const COMPANION_VOICES: ReadonlyArray<{
  value: CompanionVoiceName;
  label: string;
  description: string;
}> = [
  { value: 'Zephyr', label: 'Zephyr (Default)', description: 'Calm, bright, clear walking companion' },
  { value: 'Puck', label: 'Puck', description: 'Upbeat and responsive conversational voice' },
  { value: 'Charon', label: 'Charon', description: 'Steady, deeper, informative tone' },
  { value: 'Kore', label: 'Kore', description: 'Warm, grounded, measured cadence' },
  { value: 'Fenrir', label: 'Fenrir', description: 'Crisp, assertive, direct delivery' },
];

export interface AnalyzeRequestPayload {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  mode: FeatureMode;
  detailLevel?: SceneDetailLevel;
  question?: string;
  targetObject?: string;
  previousSummary?: string;
  alertsOnly?: boolean;
  conversationHistory?: Array<{ role: 'user' | 'assistant'; text: string }>;
}

export interface SampleScene {
  id: string;
  title: string;
  description: string;
  recommendedMode: FeatureMode;
  suggestedTarget?: string;
  imageUrl: string;
  alt: string;
}

export const SCENE_DETAIL_OPTIONS: ReadonlyArray<{
  value: SceneDetailLevel;
  label: string;
  shortDescription: string;
}> = [
  {
    value: 'brief_summary',
    label: 'Brief Summary',
    shortDescription: 'Quick 1–2 sentence overview of the space and main focus.',
  },
  {
    value: 'detailed_description',
    label: 'Detailed Description',
    shortDescription: 'Thorough layout, spatial positions, pathways, lighting, and text.',
  },
  {
    value: 'key_objects_only',
    label: 'Key Objects Only',
    shortDescription: 'Concise list of prominent visible items and where they sit.',
  },
];

export const FEATURE_MODE_LABELS: Record<FeatureMode, string> = {
  scene_description: 'Scene Description',
  safety_scan: 'Safety Scan',
  read_text: 'Read Text',
  find_object: 'Find Object',
  voice_assistant: 'Ask VisionMate',
  live_walk: 'Live Walking Assistant',
};

export const DETAIL_LEVEL_LABELS: Record<SceneDetailLevel, string> = {
  brief_summary: 'Brief Summary',
  detailed_description: 'Detailed Description',
  key_objects_only: 'Key Objects Only',
};
