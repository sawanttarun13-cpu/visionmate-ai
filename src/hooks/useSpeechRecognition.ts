import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getSpeechRecognitionConstructor,
  isSpeechRecognitionSupported,
  type SpeechRecognitionLike,
} from '../services/speechService';

export interface UseSpeechRecognitionOptions {
  onFinalTranscript: (transcript: string) => void;
  onAnnounce?: (message: string) => void;
}

export function useSpeechRecognition({
  onFinalTranscript,
  onAnnounce,
}: UseSpeechRecognitionOptions) {
  const supported = isSpeechRecognitionSupported();
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const callbackRef = useRef(onFinalTranscript);

  useEffect(() => {
    callbackRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop when already ended
      }
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(() => {
    setError(null);
    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      const msg =
        'Voice recognition is not supported in this browser. Use the text question field below instead.';
      setError(msg);
      onAnnounce?.(msg);
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore
      }
    }

    const recognition = new RecognitionCtor();
    recognition.lang = navigator.language || 'en-US';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    let finalText = '';

    recognition.onstart = () => {
      setIsListening(true);
      setInterimTranscript('');
      onAnnounce?.('Microphone listening. Speak your command or question now.');
    };

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) {
          finalText += `${transcript} `;
        } else {
          interim += transcript;
        }
      }
      setInterimTranscript((finalText + interim).trim());
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        const msg =
          'Microphone permission was denied. Allow microphone access or type your question below.';
        setError(msg);
        onAnnounce?.(msg);
      } else if (event.error === 'no-speech') {
        const msg = 'No speech was detected. Try speaking again or type your question.';
        setError(msg);
        onAnnounce?.(msg);
      } else if (event.error !== 'aborted') {
        const msg = `Voice recognition stopped (${event.error}). You can type your question below.`;
        setError(msg);
        onAnnounce?.(msg);
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      const submitted = finalText.trim();
      setInterimTranscript('');
      if (submitted) {
        callbackRef.current(submitted);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setError('Could not start voice recognition. Please type your question below.');
    }
  }, [onAnnounce]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore
        }
      }
    };
  }, []);

  return {
    supported,
    isListening,
    interimTranscript,
    error,
    startListening,
    stopListening,
    clearError: () => setError(null),
  };
}
