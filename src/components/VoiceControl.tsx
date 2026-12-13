import { useState } from 'react';
import { Mic, MicOff, Send, Volume2 } from 'lucide-react';

interface VoiceControlProps {
  speechRecognitionSupported: boolean;
  isListening: boolean;
  isAnalyzing: boolean;
  isSpeaking: boolean;
  isLiveCompanionConnected?: boolean;
  isLiveCompanionMicActive?: boolean;
  interimTranscript: string;
  recognitionError: string | null;
  hasFrame: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onStartListening: () => void;
  onStopListening: () => void;
  onSubmitQuestion: (text: string) => void;
}

const SUGGESTED_QUESTIONS = [
  'What is on the table?',
  'Describe surroundings in detail',
  'Describe key objects only',
  'Is there a chair or doorway?',
];

export function VoiceControl({
  speechRecognitionSupported,
  isListening,
  isAnalyzing,
  isSpeaking,
  isLiveCompanionConnected = false,
  isLiveCompanionMicActive = false,
  interimTranscript,
  recognitionError,
  hasFrame,
  inputRef,
  onStartListening,
  onStopListening,
  onSubmitQuestion,
}: VoiceControlProps) {
  const [questionText, setQuestionText] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = questionText.trim();
    if (!cleaned || isAnalyzing) return;
    onSubmitQuestion(cleaned);
    setQuestionText('');
  };

  return (
    <section
      aria-label="Voice assistant and follow-up questions"
      className="rounded-2xl border border-slate-800 bg-[#161B22] p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-white">Voice Assistant</h2>
          <p className="text-xs text-slate-400">
            {isLiveCompanionConnected
              ? 'Live Companion is active — speak aloud anytime or send a typed follow-up below'
              : 'Speak a command, switch detail level, or ask a follow-up question'}
          </p>
        </div>
        {isSpeaking ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-300">
            <Volume2 className="h-4 w-4" aria-hidden="true" />
            <span>Speaking</span>
          </span>
        ) : null}
      </div>

      {/* Large accessible Microphone CTA */}
      <button
        type="button"
        onClick={isListening ? onStopListening : onStartListening}
        disabled={isAnalyzing || (isLiveCompanionConnected && isLiveCompanionMicActive)}
        aria-pressed={isListening}
        aria-label={
          isLiveCompanionConnected && isLiveCompanionMicActive
            ? 'Live Companion microphone is already active hands-free'
            : isListening
            ? 'Stop listening to microphone'
            : 'Activate voice assistant microphone'
        }
        className={`w-full min-h-[56px] flex items-center justify-center gap-3 rounded-2xl border px-5 py-3.5 text-base font-bold transition-colors disabled:opacity-50 ${
          isListening
            ? 'border-amber-400 bg-amber-500/20 text-amber-100'
            : 'border-teal-400/60 bg-[#0E1116] text-white hover:border-teal-400 hover:bg-[#131B24]'
        }`}
      >
        {isLiveCompanionConnected && isLiveCompanionMicActive ? (
          <>
            <Mic className="h-5 w-5 shrink-0 text-teal-300" aria-hidden="true" />
            <span>Live Companion Mic Listening Hands-Free</span>
          </>
        ) : isListening ? (
          <>
            <MicOff className="h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
            <span>Listening... Tap to Stop</span>
          </>
        ) : (
          <>
            <Mic className="h-5 w-5 shrink-0 text-teal-300" aria-hidden="true" />
            <span>
              {isAnalyzing
                ? 'Processing your request...'
                : speechRecognitionSupported
                ? 'Tap to Speak Command or Question'
                : 'Voice Input Unavailable (Use Text Below)'}
            </span>
          </>
        )}
      </button>

      {/* Live transcript readout */}
      {isListening || interimTranscript ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-amber-400/40 bg-amber-950/20 px-4 py-3 text-sm text-amber-100"
        >
          {interimTranscript ? (
            <span>Heard: &ldquo;{interimTranscript}&rdquo;</span>
          ) : (
            <span>
              Listening... Try saying &ldquo;Detailed description&rdquo;, &ldquo;Key objects
              only&rdquo;, &ldquo;Read text&rdquo;, or &ldquo;What is on the table?&rdquo;
            </span>
          )}
        </div>
      ) : null}

      {/* Browser recognition limitation or error */}
      {!speechRecognitionSupported ? (
        <p className="text-xs leading-relaxed text-slate-400">
          Browser speech recognition is not supported on this device or browser. You can type
          any voice command or follow-up question in the accessible input below.
        </p>
      ) : null}

      {recognitionError ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/40 bg-amber-950/25 px-3.5 py-2.5 text-xs text-amber-200"
        >
          {recognitionError}
        </div>
      ) : null}

      {/* Accessible text input fallback / keyboard entry */}
      <form onSubmit={handleSubmit} className="space-y-2">
        <label htmlFor="visionmate-question-input" className="block text-xs font-semibold text-slate-300">
          Ask about the current scene or type a command
        </label>
        <div className="flex items-stretch gap-2">
          <input
            ref={inputRef}
            id="visionmate-question-input"
            type="text"
            value={questionText}
            onChange={(e) => setQuestionText(e.target.value)}
            disabled={isAnalyzing}
            placeholder={
              isLiveCompanionConnected
                ? 'Type a question for Live Companion (e.g., What does that sign say?)'
                : hasFrame
                ? 'e.g., What is beside the bottle? or Detailed description'
                : 'e.g., Describe surroundings, Safety scan, or Key objects only'
            }
            className="min-h-[48px] flex-1 rounded-xl border border-slate-700 bg-[#0E1116] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-teal-400"
          />
          <button
            type="submit"
            disabled={isAnalyzing || questionText.trim().length === 0}
            aria-label="Send question or command"
            className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-400 px-4 py-2.5 text-sm font-bold text-[#042F2E] hover:bg-teal-300 transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Ask</span>
          </button>
        </div>
      </form>

      {/* One-tap example prompts / voice commands */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-slate-400">Quick prompts</p>
        <div className="flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={isAnalyzing}
              onClick={() => onSubmitQuestion(prompt)}
              className="min-h-[40px] rounded-xl border border-slate-700/80 bg-[#0E1116] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-teal-400/70 hover:text-teal-200 transition-colors disabled:opacity-40"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
