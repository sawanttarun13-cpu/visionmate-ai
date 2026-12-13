export interface SpeechVoiceOption {
  id: string;
  voiceURI: string;
  name: string;
  lang: string;
  default: boolean;
}

export interface RawSpeechVoiceLike {
  voiceURI: string;
  name: string;
  lang: string;
  default: boolean;
}

/**
 * Deduplicates identical browser SpeechSynthesisVoice entries and guarantees a
 * unique, stable `id` for each option even when OS TTS engines reuse the same
 * `voiceURI` across multiple dialects or variants.
 */
export function normalizeVoiceOptions(
  voices: ReadonlyArray<RawSpeechVoiceLike>
): SpeechVoiceOption[] {
  const deduped: RawSpeechVoiceLike[] = [];
  const seenExact = new Set<string>();

  for (const v of voices) {
    const uri = (v.voiceURI ?? '').trim();
    const name = (v.name ?? '').trim();
    const lang = (v.lang ?? '').trim();
    const exactKey = `${uri}\0${name}\0${lang}`;
    if (seenExact.has(exactKey)) {
      continue;
    }
    seenExact.add(exactKey);
    deduped.push({ voiceURI: uri, name, lang, default: Boolean(v.default) });
  }

  const uriCounts = new Map<string, number>();
  for (const v of deduped) {
    uriCounts.set(v.voiceURI, (uriCounts.get(v.voiceURI) ?? 0) + 1);
  }

  const usedIds = new Set<string>();
  return deduped.map((v, idx) => {
    const hasDuplicateUri = (uriCounts.get(v.voiceURI) ?? 0) > 1 || !v.voiceURI;
    let id = hasDuplicateUri ? `${v.voiceURI}::${v.lang}::${v.name}` : v.voiceURI;
    if (usedIds.has(id)) {
      id = `${id}::${idx}`;
    }
    usedIds.add(id);

    return {
      id,
      voiceURI: v.voiceURI,
      name: v.name,
      lang: v.lang,
      default: v.default,
    };
  });
}

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

export function getAvailableVoices(): SpeechVoiceOption[] {
  if (!isSpeechSynthesisSupported()) return [];
  return normalizeVoiceOptions(window.speechSynthesis.getVoices());
}

export function cancelSpeech(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore browser synthesis cancel quirks
  }
}

export function speakText(options: {
  text: string;
  rate: number;
  voiceUri?: string;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (reason: string) => void;
}): boolean {
  if (!isSpeechSynthesisSupported()) {
    options.onError?.('Speech synthesis is not supported in this browser.');
    return false;
  }

  const cleaned = options.text.trim();
  if (!cleaned) return false;

  // Always cancel prior speech to prevent overlapping audio
  cancelSpeech();

  const utterance = new SpeechSynthesisUtterance(cleaned);
  utterance.rate = Math.min(1.8, Math.max(0.6, options.rate || 1.0));
  utterance.pitch = 1.0;

  if (options.voiceUri) {
    const rawVoices = window.speechSynthesis.getVoices();
    const normalized = normalizeVoiceOptions(rawVoices);
    const matchedOption =
      normalized.find((v) => v.id === options.voiceUri) ??
      normalized.find((v) => v.voiceURI === options.voiceUri);

    const match = matchedOption
      ? rawVoices.find(
          (v) =>
            v.voiceURI.trim() === matchedOption.voiceURI &&
            v.lang.trim() === matchedOption.lang &&
            v.name.trim() === matchedOption.name
        ) ?? rawVoices.find((v) => v.voiceURI === matchedOption.voiceURI)
      : rawVoices.find((v) => v.voiceURI === options.voiceUri);

    if (match) {
      utterance.voice = match;
    }
  }

  utterance.onstart = () => options.onStart?.();
  utterance.onend = () => options.onEnd?.();
  utterance.onerror = (event) => {
    if (event.error === 'canceled' || event.error === 'interrupted') {
      options.onEnd?.();
      return;
    }
    options.onEnd?.();
    options.onError?.(`Speech playback error: ${event.error}`);
  };

  window.speechSynthesis.speak(utterance);
  return true;
}

interface SpeechRecognitionConstructor {
  new (): SpeechRecognitionLike;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<{
          isFinal: boolean;
          0: { transcript: string };
        }>;
      }) => void)
    | null;
}

export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

/**
 * Plays a brief, clear Web Audio alert chime before spoken hazard warnings
 * so blind and low-vision users immediately distinguish alerts from routine updates.
 */
export function playHazardAlertTone(priority: 'HIGH' | 'MEDIUM'): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const playBeep = (startOffset: number, freq: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.16, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (priority === 'HIGH') {
      playBeep(0, 880, 0.12);
      playBeep(0.16, 1046, 0.14);
    } else {
      playBeep(0, 660, 0.13);
    }

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore Web Audio autoplay restriction cleanly
  }
}
