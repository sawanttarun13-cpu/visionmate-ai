import { COMPANION_VOICES, type CompanionVoiceName, type HistoryItem, type UserSettings } from '../types/vision';
import { clampSpeechRate, DEFAULT_SETTINGS } from '../utils/validators';
import { ALLOWED_DETAIL_LEVELS } from '../utils/promptBuilder';

const SETTINGS_KEY = 'visionmate_settings_v1';
const HISTORY_KEY = 'visionmate_history_v1';
const MAX_HISTORY_ITEMS = 40;

export function loadSettings(): UserSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<UserSettings>;

    const sceneDetailLevel =
      parsed.sceneDetailLevel && ALLOWED_DETAIL_LEVELS.includes(parsed.sceneDetailLevel)
        ? parsed.sceneDetailLevel
        : DEFAULT_SETTINGS.sceneDetailLevel;

    const cadence =
      parsed.liveWalkCadenceMs === 2500 ||
      parsed.liveWalkCadenceMs === 4000 ||
      parsed.liveWalkCadenceMs === 6000
        ? parsed.liveWalkCadenceMs
        : DEFAULT_SETTINGS.liveWalkCadenceMs;

    return {
      voiceOutputEnabled:
        typeof parsed.voiceOutputEnabled === 'boolean'
          ? parsed.voiceOutputEnabled
          : DEFAULT_SETTINGS.voiceOutputEnabled,
      autoSpeakResponses:
        typeof parsed.autoSpeakResponses === 'boolean'
          ? parsed.autoSpeakResponses
          : DEFAULT_SETTINGS.autoSpeakResponses,
      speechRate: clampSpeechRate(
        typeof parsed.speechRate === 'number'
          ? parsed.speechRate
          : DEFAULT_SETTINGS.speechRate
      ),
      preferredVoiceUri:
        typeof parsed.preferredVoiceUri === 'string' ? parsed.preferredVoiceUri : '',
      preferredCamera:
        parsed.preferredCamera === 'user' || parsed.preferredCamera === 'environment'
          ? parsed.preferredCamera
          : DEFAULT_SETTINGS.preferredCamera,
      sceneDetailLevel,
      liveEngineMode:
        parsed.liveEngineMode === 'companion' || parsed.liveEngineMode === 'snapshot'
          ? parsed.liveEngineMode
          : DEFAULT_SETTINGS.liveEngineMode,
      companionVoiceName: COMPANION_VOICES.some((v) => v.value === parsed.companionVoiceName)
        ? (parsed.companionVoiceName as CompanionVoiceName)
        : DEFAULT_SETTINGS.companionVoiceName,
      localRadarEnabled:
        typeof parsed.localRadarEnabled === 'boolean'
          ? parsed.localRadarEnabled
          : DEFAULT_SETTINGS.localRadarEnabled,
      localRadarOverlayVisible:
        typeof parsed.localRadarOverlayVisible === 'boolean'
          ? parsed.localRadarOverlayVisible
          : DEFAULT_SETTINGS.localRadarOverlayVisible,
      hapticFeedbackEnabled:
        typeof parsed.hapticFeedbackEnabled === 'boolean'
          ? parsed.hapticFeedbackEnabled
          : DEFAULT_SETTINGS.hapticFeedbackEnabled,
      liveAlertsOnly:
        typeof parsed.liveAlertsOnly === 'boolean'
          ? parsed.liveAlertsOnly
          : DEFAULT_SETTINGS.liveAlertsOnly,
      liveWalkCadenceMs: cadence,
      liveAlertChimeEnabled:
        typeof parsed.liveAlertChimeEnabled === 'boolean'
          ? parsed.liveAlertChimeEnabled
          : DEFAULT_SETTINGS.liveAlertChimeEnabled,
      saveImagesLocally:
        typeof parsed.saveImagesLocally === 'boolean' ? parsed.saveImagesLocally : false,
      largeTextMode:
        typeof parsed.largeTextMode === 'boolean' ? parsed.largeTextMode : false,
      reducedMotion:
        typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : false,
      emergencyContact: {
        name:
          typeof parsed.emergencyContact?.name === 'string'
            ? parsed.emergencyContact.name
            : '',
        phone:
          typeof parsed.emergencyContact?.phone === 'string'
            ? parsed.emergencyContact.phone
            : '',
        notes:
          typeof parsed.emergencyContact?.notes === 'string'
            ? parsed.emergencyContact.notes
            : '',
      },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: UserSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadHistory(): HistoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is HistoryItem =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.timestamp === 'string' &&
        Boolean(item.result)
    );
  } catch {
    return [];
  }
}

export function saveHistory(items: HistoryItem[]): void {
  if (typeof window === 'undefined') return;
  const trimmed = items.slice(0, MAX_HISTORY_ITEMS);
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // If quota exceeded due to optional saved images, strip images and retry
    const withoutImages = trimmed.map(({ imageDataUrl: _unused, ...rest }) => rest);
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(withoutImages));
    } catch {
      // Storage unavailable
    }
  }
}

export function clearStoredHistory(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(HISTORY_KEY);
  } catch {
    // Ignore
  }
}
