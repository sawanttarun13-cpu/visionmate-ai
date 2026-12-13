import type { CompanionVoiceName } from '../types/vision.ts';

export const GEMINI_LIVE_MODEL = 'gemini-3.8-live';

export const ALLOWED_COMPANION_VOICES: ReadonlyArray<CompanionVoiceName> = [
  'Zephyr',
  'Puck',
  'Charon',
  'Kore',
  'Fenrir',
];

export const MAX_WS_AUDIO_B64_CHARS = 262_144; // ~192 KB per PCM chunk
export const MAX_WS_VIDEO_B64_CHARS = 1_400_000; // ~1 MB per JPEG frame
export const MAX_WS_TEXT_CHARS = 600;
export const MIN_LIVE_VIDEO_INTERVAL_MS = 900; // Enforces <= 1 FPS video streaming

export type ClientLiveMessage =
  | {
      type: 'init';
      voiceName: CompanionVoiceName;
      alertsOnly: boolean;
      greeting: boolean;
    }
  | {
      type: 'audio';
      data: string;
      mimeType: string;
    }
  | {
      type: 'video';
      data: string;
      mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    }
  | {
      type: 'text';
      text: string;
      source: 'user' | 'radar';
    }
  | {
      type: 'update_config';
      alertsOnly: boolean;
    }
  | {
      type: 'audio_end';
    }
  | {
      type: 'stop';
    };

export type ServerLiveMessage =
  | {
      type: 'ready';
      model: string;
      voiceName: CompanionVoiceName;
    }
  | {
      type: 'audio';
      data: string;
      mimeType: string;
    }
  | {
      type: 'input_transcript';
      text: string;
      isFinal?: boolean;
    }
  | {
      type: 'output_transcript';
      text: string;
      isFinal?: boolean;
    }
  | {
      type: 'turn_complete';
    }
  | {
      type: 'interrupted';
    }
  | {
      type: 'error';
      code: string;
      message: string;
    };

const BASE64_PATTERN = /^[A-Za-z0-9+/=\r\n]+$/;
const ALLOWED_VIDEO_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export interface ClientMessageValidation {
  valid: boolean;
  error?: string;
  message?: ClientLiveMessage;
}

export function validateClientLiveMessage(raw: unknown): ClientMessageValidation {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: 'WebSocket payload must be a JSON object.' };
  }

  const msg = raw as Record<string, unknown>;
  const type = msg.type;

  if (type === 'init') {
    const rawVoice = typeof msg.voiceName === 'string' ? msg.voiceName.trim() : 'Zephyr';
    const voiceName: CompanionVoiceName = ALLOWED_COMPANION_VOICES.includes(
      rawVoice as CompanionVoiceName
    )
      ? (rawVoice as CompanionVoiceName)
      : 'Zephyr';

    return {
      valid: true,
      message: {
        type: 'init',
        voiceName,
        alertsOnly: typeof msg.alertsOnly === 'boolean' ? msg.alertsOnly : false,
        greeting: typeof msg.greeting === 'boolean' ? msg.greeting : true,
      },
    };
  }

  if (type === 'audio') {
    if (typeof msg.data !== 'string' || msg.data.trim().length < 4) {
      return { valid: false, error: 'Audio chunk must contain non-empty base64 data.' };
    }
    const cleaned = msg.data.trim();
    if (cleaned.length > MAX_WS_AUDIO_B64_CHARS) {
      return { valid: false, error: 'Audio chunk exceeds maximum allowed payload size.' };
    }
    if (!BASE64_PATTERN.test(cleaned)) {
      return { valid: false, error: 'Audio chunk encoding is invalid.' };
    }
    const mimeType =
      typeof msg.mimeType === 'string' && msg.mimeType.startsWith('audio/pcm')
        ? msg.mimeType.trim()
        : 'audio/pcm;rate=16000';
    return {
      valid: true,
      message: {
        type: 'audio',
        data: cleaned,
        mimeType,
      },
    };
  }

  if (type === 'video') {
    if (typeof msg.data !== 'string' || msg.data.trim().length < 32) {
      return { valid: false, error: 'Video frame must contain valid base64 image data.' };
    }
    const cleaned = msg.data
      .replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '')
      .trim();
    if (cleaned.length > MAX_WS_VIDEO_B64_CHARS) {
      return { valid: false, error: 'Video frame exceeds maximum allowed payload size.' };
    }
    if (!BASE64_PATTERN.test(cleaned)) {
      return { valid: false, error: 'Video frame encoding is invalid.' };
    }
    const mimeType =
      typeof msg.mimeType === 'string' && ALLOWED_VIDEO_MIMES.has(msg.mimeType)
        ? (msg.mimeType as 'image/jpeg' | 'image/png' | 'image/webp')
        : 'image/jpeg';
    return {
      valid: true,
      message: {
        type: 'video',
        data: cleaned,
        mimeType,
      },
    };
  }

  if (type === 'text') {
    if (typeof msg.text !== 'string' || msg.text.trim().length === 0) {
      return { valid: false, error: 'Text message cannot be empty.' };
    }
    const text = msg.text.trim().slice(0, MAX_WS_TEXT_CHARS);
    const source = msg.source === 'radar' ? 'radar' : 'user';
    return {
      valid: true,
      message: {
        type: 'text',
        text,
        source,
      },
    };
  }

  if (type === 'update_config') {
    return {
      valid: true,
      message: {
        type: 'update_config',
        alertsOnly: typeof msg.alertsOnly === 'boolean' ? msg.alertsOnly : false,
      },
    };
  }

  if (type === 'audio_end') {
    return { valid: true, message: { type: 'audio_end' } };
  }

  if (type === 'stop') {
    return { valid: true, message: { type: 'stop' } };
  }

  return { valid: false, error: 'Unsupported WebSocket message type.' };
}

export function buildLiveCompanionSystemInstruction(alertsOnly: boolean): string {
  return [
    'You are VisionMate Live Companion, a calm, alert-first real-time voice and vision assistant helping a blind or low-vision user navigate.',
    'STRICT SAFETY & ETHICS RULES:',
    '1. Never claim that a path, floor, street, or environment is completely safe or clear to walk.',
    '2. Never invent exact physical distances in feet, inches, or meters. Use relative visual framing like ahead, foreground, left side, center, or right side.',
    '3. Never fabricate objects, people, or sign text that are not clearly visible in the camera stream.',
    '4. Mention uncertainty immediately if the camera looks blocked, too dark, heavily blurred, or cropped.',
    'WALKING & CONVERSATION BEHAVIOR:',
    '5. Prioritize immediate hazards first: stairs, steps, curbs, wet floor cones, wet surfaces, moving vehicles, bikes, furniture edges, low overhangs, or people in the path.',
    '6. Keep every spoken response crisp, natural, and under 2 concise sentences while walking so the user can listen effortlessly.',
    '7. When the user speaks a question (such as asking about a sign, doorway, or object), answer immediately and concisely based on what is visible right now.',
    '8. If you receive a [LOCAL RADAR HAZARD] cue while speaking, pause your explanation and deliver the directional hazard warning immediately in under 10 words.',
    alertsOnly
      ? '9. PREFERENCE — ALERTS ONLY: Stay completely silent during normal clear walking. Speak ONLY when an immediate hazard, step, or sudden obstacle appears, OR when the user directly speaks or types a question.'
      : '9. PREFERENCE — ALERT-FIRST + Q&A: Interrupt immediately for steps, hazards, or sudden changes, give brief calm orientation only when the scene meaningfully changes, and answer every user question right away.',
  ].join(' ');
}
