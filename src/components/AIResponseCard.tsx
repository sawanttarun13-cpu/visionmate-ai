import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import {
  DETAIL_LEVEL_LABELS,
  FEATURE_MODE_LABELS,
  type AnalysisResult,
  type CompanionVoiceName,
  type ConversationTurn,
  type LiveConnectionState,
  type LiveTranscriptItem,
  type ObstacleDetection,
  type SafetyPriority,
} from '../types/vision';
import { SafetyAlert } from './SafetyAlert';

interface AIResponseCardProps {
  result: AnalysisResult | null;
  conversation: ConversationTurn[];
  isAnalyzing: boolean;
  isLiveWalking?: boolean;
  isLiveCompanion?: boolean;
  companionState?: LiveConnectionState;
  companionVoiceName?: CompanionVoiceName;
  liveTranscripts?: LiveTranscriptItem[];
  radarLastWarning?: {
    text: string;
    priority: SafetyPriority;
    timestamp: string;
  } | null;
  radarDetections?: ObstacleDetection[];
  isSpeaking: boolean;
  error: string | null;
  speechSupported: boolean;
  onRepeat: (text?: string) => void;
  onStopSpeaking: () => void;
  onRetry?: () => void;
}

export function AIResponseCard({
  result,
  conversation,
  isAnalyzing,
  isLiveWalking = false,
  isLiveCompanion = false,
  companionState = 'disconnected',
  companionVoiceName = 'Zephyr',
  liveTranscripts = [],
  radarLastWarning = null,
  radarDetections = [],
  isSpeaking,
  error,
  speechSupported,
  onRepeat,
  onStopSpeaking,
  onRetry,
}: AIResponseCardProps) {
  const [ocrView, setOcrView] = useState<'text' | 'summary'>('text');
  const showBlockingLoader = isAnalyzing && (!isLiveWalking || !result);
  const showLiveFeed = isLiveCompanion || liveTranscripts.length > 0;

  return (
    <section
      aria-label="VisionMate AI response"
      aria-busy={isAnalyzing}
      className="rounded-2xl border border-slate-800 bg-[#161B22] p-5 space-y-4"
      data-testid="ai-response-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white">
            {showLiveFeed && isLiveCompanion ? 'Live Companion Feed' : 'AI Response'}
          </h2>
          {showLiveFeed && isLiveCompanion ? (
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>Live Companion</span>
              <span aria-hidden="true">·</span>
              <span className="text-teal-300 font-medium">{companionVoiceName}</span>
              <span aria-hidden="true">·</span>
              <span>
                {companionState === 'connected'
                  ? 'Streaming transcript'
                  : companionState === 'connecting'
                  ? 'Connecting'
                  : 'Reconnecting'}
              </span>
            </div>
          ) : result ? (
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>{FEATURE_MODE_LABELS[result.mode]}</span>
              {result.detailLevel ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-teal-300 font-medium">
                    {DETAIL_LEVEL_LABELS[result.detailLevel]}
                  </span>
                </>
              ) : null}
              {isLiveWalking && isAnalyzing ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-teal-300 font-medium">Updating live view</span>
                </>
              ) : null}
              <span aria-hidden="true">·</span>
              <time className="font-mono tabular-nums" dateTime={result.timestamp}>
                {new Date(result.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </time>
            </div>
          ) : (
            <p className="mt-0.5 text-xs text-slate-400">
              Spoken alerts and visual descriptions appear here
            </p>
          )}
        </div>

        {/* Audio playback controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!result || showBlockingLoader || !speechSupported}
            onClick={() => onRepeat(result?.speak_response)}
            aria-label="Repeat spoken AI response"
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0E1116] px-3.5 py-2 text-xs font-semibold text-slate-100 hover:border-teal-400 hover:text-teal-200 transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Repeat</span>
          </button>

          <button
            type="button"
            disabled={!isSpeaking}
            onClick={onStopSpeaking}
            aria-label="Stop speaking"
            className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              isSpeaking
                ? 'border-rose-400/70 bg-rose-950/50 text-rose-100 hover:bg-rose-900/60'
                : 'border-slate-800 bg-[#0E1116] text-slate-500 cursor-not-allowed'
            }`}
          >
            <Square className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true" />
            <span>Stop Speaking</span>
          </button>
        </div>
      </div>

      {/* Analyzing state */}
      {showBlockingLoader ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-teal-500/30 bg-[#0E1116] p-5 flex items-center gap-3.5"
        >
          <Loader2 className="h-6 w-6 shrink-0 animate-spin text-teal-300" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-white">
              {isLiveWalking ? 'Starting live walking scan...' : 'Analyzing captured image...'}
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              {isLiveWalking
                ? 'Checking ahead for steps, obstacles, and immediate hazards first.'
                : 'Your spoken response will play automatically when voice output is enabled.'}
            </p>
          </div>
        </div>
      ) : null}

      {/* Error state */}
      {error && !showBlockingLoader ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/50 bg-rose-950/35 p-4 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-300 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-rose-100">Analysis could not be completed</p>
              <p className="text-sm leading-relaxed text-rose-200/90">{error}</p>
            </div>
          </div>
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[44px] rounded-xl border border-rose-400/60 bg-rose-900/40 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-900/70 transition-colors"
            >
              Try Again
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Structured result display */}
      {result && !showBlockingLoader ? (
        <div className="space-y-4">
          {(result.mode === 'safety_scan' || result.mode === 'live_walk') && result.priority ? (
            <SafetyAlert priority={result.priority} hazards={result.potential_hazards} />
          ) : null}

          {result.mode === 'find_object' && typeof result.object_found === 'boolean' ? (
            <div
              className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-semibold ${
                result.object_found
                  ? 'border-teal-500/50 bg-teal-950/30 text-teal-100'
                  : 'border-amber-500/50 bg-amber-950/25 text-amber-100'
              }`}
            >
              {result.object_found ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-teal-300" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
              )}
              <span>
                {result.object_found
                  ? `Visible in frame: ${result.targetObject || 'Requested object'}`
                  : `Not clearly visible: ${result.targetObject || 'Requested object'}`}
              </span>
            </div>
          ) : null}

          {/* OCR toggle controls when in Read Text mode */}
          {result.mode === 'read_text' ? (
            <div className="space-y-3">
              <div
                className="flex flex-wrap items-center gap-2"
                role="group"
                aria-label="Text reading controls"
              >
                <button
                  type="button"
                  aria-pressed={ocrView === 'text'}
                  onClick={() => {
                    setOcrView('text');
                    if (result.extracted_text) onRepeat(result.extracted_text);
                  }}
                  className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    ocrView === 'text'
                      ? 'border-teal-400 bg-teal-400/15 text-teal-200'
                      : 'border-slate-700 bg-[#0E1116] text-slate-300 hover:text-white'
                  }`}
                >
                  <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Read Full Text</span>
                </button>
                <button
                  type="button"
                  aria-pressed={ocrView === 'summary'}
                  onClick={() => {
                    setOcrView('summary');
                    onRepeat(result.summary);
                  }}
                  className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    ocrView === 'summary'
                      ? 'border-teal-400 bg-teal-400/15 text-teal-200'
                      : 'border-slate-700 bg-[#0E1116] text-slate-300 hover:text-white'
                  }`}
                >
                  <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Read Summary</span>
                </button>
              </div>

              {ocrView === 'text' && result.extracted_text ? (
                <div className="rounded-xl border border-slate-800 bg-[#0E1116] p-4">
                  <p className="text-xs font-semibold text-slate-400 mb-2">Extracted Text</p>
                  <pre className="whitespace-pre-wrap font-sans text-base leading-relaxed text-white">
                    {result.extracted_text}
                  </pre>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Main readable response */}
          <div className="space-y-3">
            <p className="text-base sm:text-lg leading-relaxed text-white font-medium">
              {result.summary}
            </p>

            {result.observations.length > 0 ? (
              <div className="pt-2 border-t border-slate-800/80 space-y-2">
                <h3 className="text-xs font-semibold text-slate-400">
                  {result.detailLevel === 'key_objects_only'
                    ? 'Key Objects Identified'
                    : 'Key Observations'}
                </h3>
                <ul className="space-y-1.5 text-sm leading-relaxed text-slate-200">
                  {result.observations.map((obs, idx) => (
                    <li key={`${obs}-${idx}`} className="flex items-start gap-2.5">
                      <span
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-400"
                        aria-hidden="true"
                      />
                      <span>{obs}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <p className="pt-2 border-t border-slate-800/80 text-xs leading-relaxed text-slate-400">
              {result.confidence_note}
            </p>
          </div>

          {/* Contextual conversation history for the active image */}
          {conversation.length > 2 ? (
            <div className="pt-3 border-t border-slate-800 space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-400">
                Follow-Up Conversation on Current Frame
              </h3>
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {conversation.slice(0, -1).map((turn, idx) => (
                  <div
                    key={`${turn.timestamp}-${idx}`}
                    className={`rounded-xl px-3.5 py-2.5 text-sm ${
                      turn.role === 'user'
                        ? 'bg-[#0E1116] text-teal-200 border border-slate-800'
                        : 'bg-[#1B222C] text-slate-200'
                    }`}
                  >
                    <span className="block text-[11px] font-semibold text-slate-400 mb-0.5">
                      {turn.role === 'user' ? 'You asked' : 'VisionMate'}
                    </span>
                    <p className="leading-relaxed">{turn.text}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Tier-1 Local Obstacle Radar latest alert / detection summary */}
      {radarLastWarning ? (
        <div
          role={radarLastWarning.priority === 'HIGH' ? 'alert' : 'status'}
          data-testid="radar-warning-banner"
          className={`rounded-xl border px-4 py-3 text-sm ${
            radarLastWarning.priority === 'HIGH'
              ? 'border-rose-500/60 bg-rose-950/35 text-rose-100'
              : radarLastWarning.priority === 'MEDIUM'
              ? 'border-amber-500/50 bg-amber-950/25 text-amber-100'
              : 'border-slate-800 bg-[#0E1116] text-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">{radarLastWarning.text}</span>
            {radarDetections.length > 0 ? (
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {radarDetections.length} object{radarDetections.length === 1 ? '' : 's'}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Real-time Live Companion Transcript Stream */}
      {showLiveFeed && !showBlockingLoader ? (
        <div className="space-y-3" data-testid="live-transcript-feed">
          {liveTranscripts.length > 0 ? (
            <div
              className="space-y-2.5 max-h-72 overflow-y-auto pr-1"
              aria-live="polite"
            >
              {liveTranscripts.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-xl border px-3.5 py-2.5 text-sm ${
                    item.role === 'radar'
                      ? 'border-amber-500/50 bg-amber-950/25 text-amber-100'
                      : item.role === 'user'
                      ? 'border-slate-700 bg-[#0E1116] text-teal-200'
                      : 'border-slate-800 bg-[#1B222C] text-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-400 mb-0.5">
                    <span>
                      {item.role === 'radar'
                        ? 'Local Radar (<100ms)'
                        : item.role === 'user'
                        ? 'You'
                        : `Live Companion · ${companionVoiceName}`}
                    </span>
                    <time className="font-mono tabular-nums">
                      {new Date(item.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </time>
                  </div>
                  <p className="leading-relaxed">{item.text}</p>
                </div>
              ))}
            </div>
          ) : isLiveCompanion ? (
            <div className="rounded-xl border border-slate-800 bg-[#0E1116] p-4 text-sm text-slate-300">
              {companionState === 'connecting'
                ? 'Connecting Live Companion audio and 1 FPS camera stream...'
                : 'Live Companion is listening. Speak a question anytime or ask via text below.'}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Idle empty state */}
      {!result && !isAnalyzing && !error && !showLiveFeed && !radarLastWarning ? (
        <div className="rounded-xl border border-slate-800/80 bg-[#0E1116] p-5 space-y-2">
          <p className="text-sm font-semibold text-slate-200">
            Ready to describe what is in front of you
          </p>
          <p className="text-sm leading-relaxed text-slate-400">
            Start your camera, upload a photo, or pick a Test Scene, then press{' '}
            <strong className="text-white">Describe My Surroundings</strong> or use one of the
            quick actions. Choose <strong className="text-teal-300">Brief Summary</strong>,{' '}
            <strong className="text-teal-300">Detailed Description</strong>, or{' '}
            <strong className="text-teal-300">Key Objects Only</strong> anytime.
          </p>
        </div>
      ) : null}
    </section>
  );
}
