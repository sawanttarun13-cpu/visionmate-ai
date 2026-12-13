import { useCallback, useEffect, useRef, useState } from 'react';
import {
  cancelSpeech,
  getAvailableVoices,
  isSpeechSynthesisSupported,
  speakText,
  type SpeechVoiceOption,
} from '../services/speechService';

export interface UseSpeechSynthesisOptions {
  enabled: boolean;
  rate: number;
  voiceUri: string;
}

export function useSpeechSynthesis({
  enabled,
  rate,
  voiceUri,
}: UseSpeechSynthesisOptions) {
  const supported = isSpeechSynthesisSupported();
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voices, setVoices] = useState<SpeechVoiceOption[]>([]);
  const [lastSpokenText, setLastSpokenText] = useState('');
  const [speechError, setSpeechError] = useState<string | null>(null);
  const enabledRef = useRef(enabled);

  useEffect(() => {
    enabledRef.current = enabled;
    if (!enabled) {
      cancelSpeech();
      setIsSpeaking(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!supported) return;

    const refreshVoices = () => {
      setVoices(getAvailableVoices());
    };
    refreshVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', refreshVoices);
      cancelSpeech();
    };
  }, [supported]);

  const stop = useCallback(() => {
    cancelSpeech();
    setIsSpeaking(false);
  }, []);

  const speak = useCallback(
    (text: string, force = false) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      setLastSpokenText(cleaned);

      if (!force && !enabledRef.current) {
        return;
      }
      if (!supported) {
        setSpeechError('Text-to-speech is not supported in this browser.');
        return;
      }

      setSpeechError(null);
      speakText({
        text: cleaned,
        rate,
        voiceUri,
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false),
        onError: (reason) => {
          setIsSpeaking(false);
          setSpeechError(reason);
        },
      });
    },
    [rate, supported, voiceUri]
  );

  const repeat = useCallback(() => {
    if (!lastSpokenText) return;
    speak(lastSpokenText, true);
  }, [lastSpokenText, speak]);

  return {
    supported,
    isSpeaking,
    voices,
    lastSpokenText,
    speechError,
    speak,
    stop,
    repeat,
  };
}
