import type {
  AnalysisResult,
  EmergencyContact,
  HistoryItem,
  UserSettings,
} from '../types/vision';

export const DEFAULT_SETTINGS: UserSettings = {
  voiceOutputEnabled: true,
  autoSpeakResponses: true,
  speechRate: 1.0,
  preferredVoiceUri: '',
  preferredCamera: 'environment',
  sceneDetailLevel: 'brief_summary',
  liveEngineMode: 'companion',
  companionVoiceName: 'Zephyr',
  localRadarEnabled: true,
  localRadarOverlayVisible: true,
  hapticFeedbackEnabled: true,
  liveAlertsOnly: false,
  liveWalkCadenceMs: 4000,
  liveAlertChimeEnabled: true,
  saveImagesLocally: false,
  largeTextMode: false,
  reducedMotion: false,
  emergencyContact: {
    name: '',
    phone: '',
    notes: '',
  },
};

/**
 * Strips any unsafe characters so `tel:` href values can never inject script or invalid schemes.
 */
export function sanitizePhoneNumber(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/[^0-9]/g, '');
  if (!digits) return '';
  return hasLeadingPlus ? `+${digits}` : digits;
}

export function buildSafeTelHref(phone: string): string | null {
  const sanitized = sanitizePhoneNumber(phone);
  if (sanitized.length < 3) {
    return null;
  }
  return `tel:${sanitized}`;
}

export function validateEmergencyContact(contact: EmergencyContact): {
  valid: boolean;
  error?: string;
} {
  const name = contact.name.trim();
  const sanitizedPhone = sanitizePhoneNumber(contact.phone);

  if (!name) {
    return { valid: false, error: 'Please enter a contact name.' };
  }
  if (sanitizedPhone.length < 3) {
    return { valid: false, error: 'Please enter a valid phone number (at least 3 digits).' };
  }
  return { valid: true };
}

export function createHistoryEntry(params: {
  result: AnalysisResult;
  userQuestion: string;
  imageDataUrl?: string;
  saveImagesLocally: boolean;
}): HistoryItem {
  const entry: HistoryItem = {
    id: params.result.id,
    timestamp: params.result.timestamp,
    mode: params.result.mode,
    detailLevel: params.result.detailLevel,
    userQuestion: params.userQuestion,
    result: params.result,
  };

  if (params.saveImagesLocally && params.imageDataUrl) {
    entry.imageDataUrl = params.imageDataUrl;
  }

  return entry;
}

export function clampSpeechRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1.0;
  return Math.min(1.8, Math.max(0.6, Math.round(rate * 10) / 10));
}
