import { useRef, useState } from 'react';
import { Search, Volume2, VolumeX } from 'lucide-react';
import type {
  AnalysisResult,
  AppStatus,
  CameraFacingMode,
  CapturedFrame,
  CompanionVoiceName,
  ConversationTurn,
  DetectorStatus,
  FeatureMode,
  LiveConnectionState,
  LiveEngineMode,
  LiveTranscriptItem,
  LiveWalkCadenceMs,
  ObstacleDetection,
  SafetyPriority,
  SceneDetailLevel,
} from '../types/vision';
import type { CameraErrorInfo } from '../services/cameraService';
import { StatusIndicator } from '../components/StatusIndicator';
import { CameraView } from '../components/CameraView';
import { LiveWalkPanel } from '../components/LiveWalkPanel';
import { MainActionButton } from '../components/MainActionButton';
import { SceneDetailSelector } from '../components/SceneDetailSelector';
import { QuickActionGrid } from '../components/QuickActionGrid';
import { AIResponseCard } from '../components/AIResponseCard';
import { VoiceControl } from '../components/VoiceControl';

interface HomeProps {
  status: AppStatus;
  statusDetail?: string;
  activeMode: FeatureMode;
  detailLevel: SceneDetailLevel;
  voiceOutputEnabled: boolean;
  liveEngineMode: LiveEngineMode;
  companionVoiceName: CompanionVoiceName;
  companionState: LiveConnectionState;
  isLiveCompanion: boolean;
  isCompanionMicActive: boolean;
  isCompanionMicMuted: boolean;
  companionMicError: string | null;
  companionError: string | null;
  isModelSpeaking: boolean;
  companionAudioLevel: number;
  companionVideoFramesSent: number;
  liveTranscripts: LiveTranscriptItem[];
  localRadarEnabled: boolean;
  localRadarOverlayVisible: boolean;
  detectorStatus: DetectorStatus;
  detectorError: string | null;
  radarDetections: ObstacleDetection[];
  radarMediaDimensions: { width: number; height: number };
  radarLastWarning: {
    text: string;
    priority: SafetyPriority;
    timestamp: string;
  } | null;
  lastRadarLatencyMs: number | null;
  isLiveWalking: boolean;
  isSimulatedWalk: boolean;
  framesScanned: number;
  liveAlertsOnly: boolean;
  liveWalkCadenceMs: LiveWalkCadenceMs;
  liveDecisionNote: string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  cameraSupported: boolean;
  facingMode: CameraFacingMode;
  isCameraInitializing: boolean;
  isCameraActive: boolean;
  capturedFrame: CapturedFrame | null;
  cameraError: CameraErrorInfo | null;
  result: AnalysisResult | null;
  conversation: ConversationTurn[];
  isAnalyzing: boolean;
  analysisError: string | null;
  isSpeaking: boolean;
  speechSupported: boolean;
  speechRecognitionSupported: boolean;
  isListening: boolean;
  interimTranscript: string;
  recognitionError: string | null;
  showFindObjectPanel: boolean;
  findObjectQuery: string;
  onFindObjectQueryChange: (value: string) => void;
  onDetailLevelChange: (level: SceneDetailLevel) => void;
  onToggleVoiceOutput: () => void;
  onChangeEngineMode: (mode: LiveEngineMode) => void;
  onStartLiveCompanion: () => void;
  onStartCompanionWithScenes: () => void;
  onStopLiveCompanion: () => void;
  onToggleCompanionMicMute: () => void;
  onRetryCompanionMic: () => void;
  onToggleLocalRadar: () => void;
  onToggleOverlayVisible: () => void;
  onScanPhotoWithRadar: () => void;
  onStartLiveWalk: () => void;
  onStopLiveWalk: () => void;
  onStartSimulatedWalk: () => void;
  onToggleLiveAlertsOnly: (alertsOnly: boolean) => void;
  onChangeLiveCadence: (cadenceMs: LiveWalkCadenceMs) => void;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onSwitchCamera: () => void;
  onCapture: () => void;
  onRetake: () => void;
  onUploadFile: (file: File) => void;
  onSelectSample: (imageUrl: string, label: string) => void;
  onDescribeSurroundings: () => void;
  onSafetyScan: () => void;
  onReadText: () => void;
  onOpenFindObject: () => void;
  onSubmitFindObject: (target: string) => void;
  onRepeatAudio: (text?: string) => void;
  onStopSpeaking: () => void;
  onRetryLast: () => void;
  onStartListening: () => void;
  onStopListening: () => void;
  onVoiceOrTextCommand: (text: string) => void;
}

const COMMON_FIND_OBJECTS = ['Water bottle', 'Phone', 'Bag', 'Chair', 'Door'];

export function Home({
  status,
  statusDetail,
  activeMode,
  detailLevel,
  voiceOutputEnabled,
  liveEngineMode,
  companionVoiceName,
  companionState,
  isLiveCompanion,
  isCompanionMicActive,
  isCompanionMicMuted,
  companionMicError,
  companionError,
  isModelSpeaking,
  companionAudioLevel,
  companionVideoFramesSent,
  liveTranscripts,
  localRadarEnabled,
  localRadarOverlayVisible,
  detectorStatus,
  detectorError,
  radarDetections,
  radarMediaDimensions,
  radarLastWarning,
  lastRadarLatencyMs,
  isLiveWalking,
  isSimulatedWalk,
  framesScanned,
  liveAlertsOnly,
  liveWalkCadenceMs,
  liveDecisionNote,
  videoRef,
  cameraSupported,
  facingMode,
  isCameraInitializing,
  isCameraActive,
  capturedFrame,
  cameraError,
  result,
  conversation,
  isAnalyzing,
  analysisError,
  isSpeaking,
  speechSupported,
  speechRecognitionSupported,
  isListening,
  interimTranscript,
  recognitionError,
  showFindObjectPanel,
  findObjectQuery,
  onFindObjectQueryChange,
  onDetailLevelChange,
  onToggleVoiceOutput,
  onChangeEngineMode,
  onStartLiveCompanion,
  onStartCompanionWithScenes,
  onStopLiveCompanion,
  onToggleCompanionMicMute,
  onRetryCompanionMic,
  onToggleLocalRadar,
  onToggleOverlayVisible,
  onScanPhotoWithRadar,
  onStartLiveWalk,
  onStopLiveWalk,
  onStartSimulatedWalk,
  onToggleLiveAlertsOnly,
  onChangeLiveCadence,
  onStartCamera,
  onStopCamera,
  onSwitchCamera,
  onCapture,
  onRetake,
  onUploadFile,
  onSelectSample,
  onDescribeSurroundings,
  onSafetyScan,
  onReadText,
  onOpenFindObject,
  onSubmitFindObject,
  onRepeatAudio,
  onStopSpeaking,
  onRetryLast,
  onStartListening,
  onStopListening,
  onVoiceOrTextCommand,
}: HomeProps) {
  const voiceInputRef = useRef<HTMLInputElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const [findValidationError, setFindValidationError] = useState<string | null>(null);

  const handleFindFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = findObjectQuery.trim();
    if (!cleaned) {
      setFindValidationError('Enter or select an object name to search for.');
      return;
    }
    setFindValidationError(null);
    onSubmitFindObject(cleaned);
  };

  const handleAskFocus = () => {
    voiceInputRef.current?.focus();
    voiceInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Compact workspace intro & live status bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
        <div className="space-y-1">
          <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight text-white">
            See the world. Hear what matters.
          </h1>
          <StatusIndicator status={status} detailText={statusDetail} />
        </div>

        <button
          type="button"
          onClick={onToggleVoiceOutput}
          aria-pressed={voiceOutputEnabled}
          aria-label={voiceOutputEnabled ? 'Mute spoken voice output' : 'Enable spoken voice output'}
          className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
            voiceOutputEnabled
              ? 'border-teal-400/50 bg-teal-400/10 text-teal-200 hover:bg-teal-400/20'
              : 'border-slate-700 bg-[#161B22] text-slate-400 hover:text-white'
          }`}
        >
          {voiceOutputEnabled ? (
            <>
              <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Voice Output On</span>
            </>
          ) : (
            <>
              <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Voice Output Off</span>
            </>
          )}
        </button>
      </div>

      {/* Main 2-column responsive layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left column: Camera + Two-Tier Live Companion / Walking Controls + On-Demand Actions */}
        <div className="space-y-5 lg:col-span-6">
          <CameraView
            videoRef={videoRef}
            supported={cameraSupported}
            facingMode={facingMode}
            isInitializing={isCameraInitializing}
            isActive={isCameraActive}
            isLiveWalking={isLiveWalking}
            isLiveCompanion={isLiveCompanion}
            companionConnectionState={companionState}
            isSimulatedWalk={isSimulatedWalk}
            liveResult={result}
            capturedFrame={capturedFrame}
            cameraError={cameraError}
            isAnalyzing={isAnalyzing}
            localRadarEnabled={localRadarEnabled}
            localRadarOverlayVisible={localRadarOverlayVisible}
            detectorStatus={detectorStatus}
            radarDetections={radarDetections}
            radarMediaDimensions={radarMediaDimensions}
            radarLastWarning={radarLastWarning}
            onStartCamera={onStartCamera}
            onStopCamera={onStopCamera}
            onSwitchCamera={onSwitchCamera}
            onCapture={onCapture}
            onRetake={onRetake}
            onUploadFile={onUploadFile}
            onSelectSample={onSelectSample}
            onStartSimulatedWalk={onStartSimulatedWalk}
            onScanPhotoWithRadar={onScanPhotoWithRadar}
            onStartCompanionWithScenes={onStartCompanionWithScenes}
          />

          {/* Two-Tier Live Companion & Snapshot Walking Primary Control */}
          <LiveWalkPanel
            engineMode={liveEngineMode}
            companionVoiceName={companionVoiceName}
            companionState={companionState}
            isMicActive={isCompanionMicActive}
            isMicMuted={isCompanionMicMuted}
            micError={companionMicError}
            companionError={companionError}
            isModelSpeaking={isModelSpeaking}
            audioLevel={companionAudioLevel}
            videoFramesSent={companionVideoFramesSent}
            localRadarEnabled={localRadarEnabled}
            localRadarOverlayVisible={localRadarOverlayVisible}
            detectorStatus={detectorStatus}
            detectorError={detectorError}
            activeDetectionsCount={radarDetections.length}
            lastRadarLatencyMs={lastRadarLatencyMs}
            isLiveWalking={isLiveWalking}
            isSimulatedWalk={isSimulatedWalk}
            isScanningFrame={isAnalyzing && isLiveWalking}
            framesScanned={framesScanned}
            liveAlertsOnly={liveAlertsOnly}
            cadenceMs={liveWalkCadenceMs}
            lastDecisionNote={liveDecisionNote}
            onChangeEngineMode={onChangeEngineMode}
            onStartLiveCompanion={onStartLiveCompanion}
            onStopLiveCompanion={onStopLiveCompanion}
            onToggleMicMute={onToggleCompanionMicMute}
            onRetryMic={onRetryCompanionMic}
            onToggleLocalRadar={onToggleLocalRadar}
            onToggleOverlayVisible={onToggleOverlayVisible}
            onStartLiveWalk={onStartLiveWalk}
            onStopLiveWalk={onStopLiveWalk}
            onToggleAlertsOnly={onToggleLiveAlertsOnly}
            onChangeCadence={onChangeLiveCadence}
          />

          {/* On-Demand Scene Description & Detail Level Control */}
          <div className="rounded-2xl border border-slate-800 bg-[#161B22] p-4 sm:p-5 space-y-4">
            <MainActionButton
              detailLevel={detailLevel}
              isAnalyzing={isAnalyzing && !isLiveWalking}
              hasImageSource={Boolean(capturedFrame || isCameraActive)}
              onClick={onDescribeSurroundings}
            />

            <div className="pt-1 border-t border-slate-800/80">
              <SceneDetailSelector
                value={detailLevel}
                onChange={onDetailLevelChange}
                disabled={isAnalyzing && !isLiveWalking}
              />
            </div>
          </div>

          {/* Secondary Quick Actions */}
          <QuickActionGrid
            activeMode={activeMode}
            isAnalyzing={isAnalyzing && !isLiveWalking}
            onSafetyScan={onSafetyScan}
            onReadText={onReadText}
            onFindObject={() => {
              onOpenFindObject();
              setTimeout(() => findInputRef.current?.focus(), 60);
            }}
            onAskVisionMate={handleAskFocus}
          />

          {/* Find Object inline target prompt */}
          {showFindObjectPanel ? (
            <section
              aria-label="Find Object search"
              className="rounded-2xl border border-teal-400/50 bg-[#161B22] p-5 space-y-3.5"
            >
              <div>
                <h2 className="text-base font-bold text-white">Find an Object</h2>
                <p className="text-xs text-slate-400">
                  Enter an item name or pick a common object below to scan the current scene.
                </p>
              </div>

              <form onSubmit={handleFindFormSubmit} className="space-y-2.5">
                <label htmlFor="find-object-input" className="sr-only">
                  Object name to locate
                </label>
                <div className="flex items-stretch gap-2">
                  <input
                    ref={findInputRef}
                    id="find-object-input"
                    type="text"
                    value={findObjectQuery}
                    onChange={(e) => {
                      onFindObjectQueryChange(e.target.value);
                      if (findValidationError) setFindValidationError(null);
                    }}
                    disabled={isAnalyzing && !isLiveWalking}
                    placeholder="e.g., blue water bottle, keys, chair, exit door"
                    className="min-h-[48px] flex-1 rounded-xl border border-slate-700 bg-[#0E1116] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-teal-400"
                  />
                  <button
                    type="submit"
                    disabled={isAnalyzing && !isLiveWalking}
                    className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-400 px-4 py-2.5 text-sm font-bold text-[#042F2E] hover:bg-teal-300 transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Locate</span>
                  </button>
                </div>

                {findValidationError ? (
                  <p role="alert" className="text-xs font-medium text-rose-300">
                    {findValidationError}
                  </p>
                ) : null}
              </form>

              <div className="flex flex-wrap gap-2">
                {COMMON_FIND_OBJECTS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    disabled={isAnalyzing && !isLiveWalking}
                    onClick={() => {
                      onFindObjectQueryChange(item);
                      setFindValidationError(null);
                      onSubmitFindObject(item);
                    }}
                    className="min-h-[40px] rounded-xl border border-slate-700 bg-[#0E1116] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-teal-400 hover:text-teal-200 transition-colors"
                  >
                    {item}
                  </button>
                ))}
              </div>
            </section>
          ) : null}
        </div>

        {/* Right column: AI Response + Live Companion Transcripts + Voice Assistant */}
        <div className="space-y-5 lg:col-span-6">
          <AIResponseCard
            result={result}
            conversation={conversation}
            isAnalyzing={isAnalyzing}
            isLiveWalking={isLiveWalking}
            isLiveCompanion={isLiveCompanion}
            companionState={companionState}
            companionVoiceName={companionVoiceName}
            liveTranscripts={liveTranscripts}
            radarLastWarning={radarLastWarning}
            radarDetections={radarDetections}
            isSpeaking={isSpeaking || isModelSpeaking}
            error={analysisError}
            speechSupported={speechSupported}
            onRepeat={onRepeatAudio}
            onStopSpeaking={onStopSpeaking}
            onRetry={analysisError ? onRetryLast : undefined}
          />

          <VoiceControl
            speechRecognitionSupported={speechRecognitionSupported}
            isListening={isListening}
            isAnalyzing={isAnalyzing && !isLiveWalking}
            isSpeaking={isSpeaking || isModelSpeaking}
            isLiveCompanionConnected={companionState === 'connected'}
            isLiveCompanionMicActive={isCompanionMicActive && !isCompanionMicMuted}
            interimTranscript={interimTranscript}
            recognitionError={recognitionError}
            hasFrame={Boolean(capturedFrame || isCameraActive)}
            inputRef={voiceInputRef}
            onStartListening={onStartListening}
            onStopListening={onStopListening}
            onSubmitQuestion={onVoiceOrTextCommand}
          />
        </div>
      </div>
    </div>
  );
}
