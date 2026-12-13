import {
  AlertCircle,
  Eye,
  EyeOff,
  Footprints,
  Mic,
  MicOff,
  PauseCircle,
  Radar,
  Radio,
  ShieldAlert,
  Volume2,
} from 'lucide-react';
import type {
  CompanionVoiceName,
  DetectorStatus,
  LiveConnectionState,
  LiveEngineMode,
  LiveWalkCadenceMs,
} from '../types/vision';

interface LiveWalkPanelProps {
  engineMode: LiveEngineMode;
  companionVoiceName: CompanionVoiceName;
  companionState: LiveConnectionState;
  isMicActive: boolean;
  isMicMuted: boolean;
  micError: string | null;
  companionError: string | null;
  isModelSpeaking: boolean;
  audioLevel: number;
  videoFramesSent: number;
  localRadarEnabled: boolean;
  localRadarOverlayVisible: boolean;
  detectorStatus: DetectorStatus;
  detectorError: string | null;
  activeDetectionsCount: number;
  lastRadarLatencyMs: number | null;
  isLiveWalking: boolean;
  isSimulatedWalk: boolean;
  isScanningFrame: boolean;
  framesScanned: number;
  liveAlertsOnly: boolean;
  cadenceMs: LiveWalkCadenceMs;
  lastDecisionNote?: string | null;
  onChangeEngineMode: (mode: LiveEngineMode) => void;
  onStartLiveCompanion: () => void;
  onStopLiveCompanion: () => void;
  onToggleMicMute: () => void;
  onRetryMic: () => void;
  onToggleLocalRadar: () => void;
  onToggleOverlayVisible: () => void;
  onStartLiveWalk: () => void;
  onStopLiveWalk: () => void;
  onToggleAlertsOnly: (alertsOnly: boolean) => void;
  onChangeCadence: (cadenceMs: LiveWalkCadenceMs) => void;
}

const CADENCE_OPTIONS: ReadonlyArray<{ value: LiveWalkCadenceMs; label: string }> = [
  { value: 2500, label: 'Fast (2.5s)' },
  { value: 4000, label: 'Balanced (4s)' },
  { value: 6000, label: 'Calm (6s)' },
];

export function LiveWalkPanel({
  engineMode,
  companionVoiceName,
  companionState,
  isMicActive,
  isMicMuted,
  micError,
  companionError,
  isModelSpeaking,
  audioLevel,
  videoFramesSent,
  localRadarEnabled,
  localRadarOverlayVisible,
  detectorStatus,
  detectorError,
  activeDetectionsCount,
  lastRadarLatencyMs,
  isLiveWalking,
  isSimulatedWalk,
  isScanningFrame,
  framesScanned,
  liveAlertsOnly,
  cadenceMs,
  lastDecisionNote,
  onChangeEngineMode,
  onStartLiveCompanion,
  onStopLiveCompanion,
  onToggleMicMute,
  onRetryMic,
  onToggleLocalRadar,
  onToggleOverlayVisible,
  onStartLiveWalk,
  onStopLiveWalk,
  onToggleAlertsOnly,
  onChangeCadence,
}: LiveWalkPanelProps) {
  const isCompanionActive =
    companionState === 'connecting' ||
    companionState === 'connected' ||
    companionState === 'reconnecting';

  const statusMetaText = (() => {
    const parts: string[] = [];
    if (engineMode === 'companion') {
      if (companionState === 'connected') {
        parts.push(`Live Companion connected (${companionVoiceName})`);
      } else if (companionState === 'connecting') {
        parts.push('Connecting Live Companion...');
      } else if (companionState === 'reconnecting') {
        parts.push('Reconnecting Live Companion...');
      } else if (companionState === 'error') {
        parts.push('Live Companion attention needed');
      } else {
        parts.push(`Live Companion ready (${companionVoiceName})`);
      }
      if (companionState === 'connected') {
        parts.push(`${videoFramesSent} frames`);
      }
    } else {
      parts.push(
        isLiveWalking
          ? `${isSimulatedWalk ? 'Simulated stream' : 'Snapshot walk active'} · ${framesScanned} checks`
          : 'Low-Data Snapshot Mode'
      );
    }

    if (localRadarEnabled) {
      if (detectorStatus === 'ready') {
        parts.push(
          lastRadarLatencyMs !== null
            ? `Local Radar active · ${activeDetectionsCount} detected · ${lastRadarLatencyMs}ms`
            : 'Local Radar ready'
        );
      } else if (detectorStatus === 'loading') {
        parts.push('Loading Local Radar...');
      } else if (detectorStatus === 'unavailable') {
        parts.push('Local Radar unavailable');
      } else {
        parts.push('Local Radar armed');
      }
    } else {
      parts.push('Local Radar paused');
    }

    return parts.join(' · ');
  })();

  const meterPercent = Math.round(Math.min(1, Math.max(0, audioLevel)) * 100);

  return (
    <section
      aria-label="Two-tier live companion and walking controls"
      className="rounded-2xl border border-slate-800 bg-[#161B22] p-4 sm:p-5 space-y-4"
      data-testid="live-walk-panel"
      data-active={isCompanionActive || isLiveWalking ? 'true' : 'false'}
      data-engine-mode={engineMode}
    >
      {/* One-tap switch between Live Companion (Streaming) and Low-Data Snapshot Mode */}
      <div
        role="group"
        aria-label="Walking assistance engine"
        className="grid grid-cols-1 gap-2 sm:grid-cols-2"
      >
        <button
          type="button"
          aria-pressed={engineMode === 'companion'}
          onClick={() => onChangeEngineMode('companion')}
          data-testid="engine-mode-companion"
          className={`min-h-[48px] flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
            engineMode === 'companion'
              ? 'border-teal-400 bg-teal-400/15 text-teal-200'
              : 'border-slate-700/80 bg-[#0E1116] text-slate-300 hover:border-slate-500 hover:text-white'
          }`}
        >
          <Radio className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Live Companion (Voice + Video)</span>
        </button>

        <button
          type="button"
          aria-pressed={engineMode === 'snapshot'}
          onClick={() => onChangeEngineMode('snapshot')}
          data-testid="engine-mode-snapshot"
          className={`min-h-[48px] flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
            engineMode === 'snapshot'
              ? 'border-teal-400 bg-teal-400/15 text-teal-200'
              : 'border-slate-700/80 bg-[#0E1116] text-slate-300 hover:border-slate-500 hover:text-white'
          }`}
        >
          <Footprints className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Low-Data Snapshot Walk</span>
        </button>
      </div>

      {/* Single dominant primary Start / Stop CTA */}
      {engineMode === 'companion' ? (
        <button
          type="button"
          onClick={isCompanionActive ? onStopLiveCompanion : onStartLiveCompanion}
          aria-pressed={isCompanionActive}
          data-testid="primary-companion-cta"
          aria-label={
            isCompanionActive
              ? 'Stop Live Companion session'
              : 'Start Live Companion with hands-free voice, camera, and fast local obstacle radar'
          }
          className={`w-full min-h-[60px] flex items-center justify-between gap-4 rounded-2xl px-5 py-4 text-left shadow-lg transition-all active:scale-[0.99] ${
            isCompanionActive
              ? 'bg-rose-600 text-white hover:bg-rose-500 shadow-rose-950/40'
              : 'bg-[#2DD4BF] text-[#042F2E] hover:bg-[#5EEAD4] shadow-teal-950/30'
          }`}
        >
          <span className="flex items-center gap-3.5 min-w-0">
            {isCompanionActive ? (
              <PauseCircle className="h-6 w-6 shrink-0" aria-hidden="true" />
            ) : (
              <Radio className="h-6 w-6 shrink-0" aria-hidden="true" />
            )}
            <span className="min-w-0">
              <span className="block text-base sm:text-lg font-extrabold tracking-tight leading-snug">
                {isCompanionActive
                  ? companionState === 'connecting'
                    ? 'Cancel Connecting Companion'
                    : 'Stop Live Companion'
                  : 'Start Live Companion'}
              </span>
              <span
                className={`block text-xs font-semibold ${
                  isCompanionActive ? 'text-rose-100' : 'text-[#042F2E]/80'
                }`}
              >
                {isCompanionActive
                  ? isModelSpeaking
                    ? 'Companion speaking · Speak anytime to interrupt (barge-in)'
                    : isMicActive && !isMicMuted
                    ? 'Listening hands-free · 1 FPS live vision + <100ms local radar'
                    : 'Session active · Type questions or unmute microphone'
                  : 'Hands-free voice Q&A + 1 FPS vision · Paired with <100ms local obstacle radar'}
              </span>
            </span>
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={isLiveWalking ? onStopLiveWalk : onStartLiveWalk}
          aria-pressed={isLiveWalking}
          data-testid="primary-snapshot-cta"
          aria-label={
            isLiveWalking
              ? 'Stop Live Walking Mode'
              : 'Start Live Walking Mode with low-data snapshots and prioritized hazard alerts'
          }
          className={`w-full min-h-[60px] flex items-center justify-between gap-4 rounded-2xl px-5 py-4 text-left shadow-lg transition-all active:scale-[0.99] ${
            isLiveWalking
              ? 'bg-rose-600 text-white hover:bg-rose-500 shadow-rose-950/40'
              : 'bg-[#2DD4BF] text-[#042F2E] hover:bg-[#5EEAD4] shadow-teal-950/30'
          }`}
        >
          <span className="flex items-center gap-3.5 min-w-0">
            {isLiveWalking ? (
              <PauseCircle className="h-6 w-6 shrink-0" aria-hidden="true" />
            ) : (
              <Footprints className="h-6 w-6 shrink-0" aria-hidden="true" />
            )}
            <span className="min-w-0">
              <span className="block text-base sm:text-lg font-extrabold tracking-tight leading-snug">
                {isLiveWalking ? 'Stop Live Walking' : 'Start Live Walking Mode'}
              </span>
              <span
                className={`block text-xs font-semibold ${
                  isLiveWalking ? 'text-rose-100' : 'text-[#042F2E]/80'
                }`}
              >
                {isLiveWalking
                  ? `${isSimulatedWalk ? 'Simulated stream' : 'Live camera'} · ${
                      isScanningFrame ? 'Checking ahead...' : `${framesScanned} checks completed`
                    }`
                  : 'Low-data frame-diffed snapshots · Saves bandwidth & API quota'}
              </span>
            </span>
          </span>
        </button>
      )}

      {/* Clean unboxed metadata status line separated by · */}
      <p
        className="text-xs font-mono text-slate-300 tabular-nums"
        data-testid="two-tier-status-line"
      >
        {statusMetaText}
      </p>

      {/* Real-time Audio Activity Bar driven strictly by real mic/playback RMS */}
      {isCompanionActive ? (
        <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-200">
              {isModelSpeaking
                ? 'Companion audio output'
                : isMicMuted
                ? 'Microphone muted'
                : isMicActive
                ? 'Microphone input level'
                : 'Audio standby'}
            </span>
            <span className="font-mono text-slate-400 tabular-nums">{meterPercent}%</span>
          </div>
          <div
            className="h-2.5 w-full overflow-hidden rounded-full bg-[#0E1116] border border-slate-800"
            role="meter"
            aria-label="Live audio activity level"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={meterPercent}
          >
            <div
              className={`h-full transition-[width] duration-75 ${
                isModelSpeaking
                  ? 'bg-[#2DD4BF]'
                  : isMicMuted
                  ? 'bg-slate-700'
                  : 'bg-teal-400/90'
              }`}
              style={{ width: `${meterPercent}%` }}
            />
          </div>
        </div>
      ) : null}

      {/* Thumb-reachable Active Controls: Mic Mute, Fast Local Radar, Overlay */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-1 border-t border-slate-800/80">
        {isCompanionActive ? (
          <button
            type="button"
            onClick={onToggleMicMute}
            aria-pressed={isMicMuted}
            disabled={!isMicActive}
            data-testid="toggle-mic-mute-btn"
            className={`min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-colors disabled:opacity-50 whitespace-nowrap ${
              isMicMuted
                ? 'border-amber-400/70 bg-amber-400/15 text-amber-100'
                : 'border-slate-700 bg-[#0E1116] text-slate-200 hover:border-teal-400 hover:text-white'
            }`}
          >
            {isMicMuted ? (
              <>
                <MicOff className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                <span>Unmute Mic</span>
              </>
            ) : (
              <>
                <Mic className="h-4 w-4 shrink-0 text-teal-300" aria-hidden="true" />
                <span>Mute Mic</span>
              </>
            )}
          </button>
        ) : null}

        <button
          type="button"
          onClick={onToggleLocalRadar}
          aria-pressed={localRadarEnabled}
          data-testid="toggle-local-radar-btn"
          className={`min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
            localRadarEnabled
              ? 'border-teal-400 bg-teal-400/15 text-teal-200'
              : 'border-slate-700 bg-[#0E1116] text-slate-300 hover:border-slate-500 hover:text-white'
          }`}
        >
          <Radar className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{localRadarEnabled ? 'Local Radar On' : 'Local Radar Off'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleOverlayVisible}
          aria-pressed={localRadarOverlayVisible}
          disabled={!localRadarEnabled}
          data-testid="toggle-radar-overlay-btn"
          className={`min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-colors disabled:opacity-40 whitespace-nowrap ${
            !isCompanionActive ? '' : 'sm:col-span-2'
          } ${
            localRadarOverlayVisible && localRadarEnabled
              ? 'border-slate-600 bg-[#0E1116] text-slate-100 hover:border-teal-400'
              : 'border-slate-800 bg-[#0E1116] text-slate-400'
          }`}
        >
          {localRadarOverlayVisible ? (
            <>
              <Eye className="h-4 w-4 shrink-0 text-teal-300" aria-hidden="true" />
              <span>Bounding Boxes Shown</span>
            </>
          ) : (
            <>
              <EyeOff className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Bounding Boxes Hidden</span>
            </>
          )}
        </button>
      </div>

      {/* Inline recovery for Mic, Live Companion WebSocket, or Local Radar errors */}
      {micError && isCompanionActive ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/50 bg-amber-950/30 p-3.5 text-xs text-amber-100 space-y-2"
        >
          <p className="font-semibold flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
            <span>Microphone Unavailable</span>
          </p>
          <p className="leading-relaxed text-amber-200/90">{micError}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onRetryMic}
              className="min-h-[40px] rounded-xl border border-amber-400/60 bg-amber-900/40 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-900/60"
            >
              Retry Microphone
            </button>
            <button
              type="button"
              onClick={() => onChangeEngineMode('snapshot')}
              className="min-h-[40px] rounded-xl border border-slate-700 bg-[#0E1116] px-3 py-1.5 text-xs font-semibold text-slate-200"
            >
              Switch to Snapshot Mode
            </button>
          </div>
        </div>
      ) : null}

      {companionError && engineMode === 'companion' ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/50 bg-rose-950/35 p-3.5 text-xs text-rose-100 space-y-2.5"
        >
          <p className="font-semibold flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
            <span>Live Companion Connection Issue</span>
          </p>
          <p className="leading-relaxed text-rose-200/90">{companionError}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onStartLiveCompanion}
              className="min-h-[40px] rounded-xl border border-rose-400/60 bg-rose-900/40 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-900/60"
            >
              Reconnect Companion
            </button>
            <button
              type="button"
              onClick={() => onChangeEngineMode('snapshot')}
              className="min-h-[40px] rounded-xl border border-slate-700 bg-[#0E1116] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-teal-400"
            >
              Switch to Low-Data Snapshot Mode
            </button>
          </div>
        </div>
      ) : null}

      {detectorError && localRadarEnabled ? (
        <div
          role="status"
          className="rounded-xl border border-amber-500/40 bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-200"
        >
          {detectorError}
        </div>
      ) : null}

      {/* Alert Priority Selector */}
      <div className="space-y-2 pt-1 border-t border-slate-800/80">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span id="walk-priority-heading" className="text-sm font-semibold text-slate-200">
            Walking narration priority
          </span>
          <span className="text-xs text-slate-400">
            Hazards always interrupt first
          </span>
        </div>

        <div
          role="group"
          aria-labelledby="walk-priority-heading"
          className="grid grid-cols-1 gap-2 sm:grid-cols-2"
        >
          <button
            type="button"
            aria-pressed={liveAlertsOnly}
            onClick={() => onToggleAlertsOnly(true)}
            className={`min-h-[48px] flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
              liveAlertsOnly
                ? 'border-amber-400 bg-amber-400/15 text-amber-100'
                : 'border-slate-700/80 bg-[#0E1116] text-slate-300 hover:border-slate-500 hover:text-white'
            }`}
          >
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Alerts Only</span>
          </button>

          <button
            type="button"
            aria-pressed={!liveAlertsOnly}
            onClick={() => onToggleAlertsOnly(false)}
            className={`min-h-[48px] flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
              !liveAlertsOnly
                ? 'border-teal-400 bg-teal-400/15 text-teal-200'
                : 'border-slate-700/80 bg-[#0E1116] text-slate-300 hover:border-slate-500 hover:text-white'
            }`}
          >
            <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{engineMode === 'companion' ? 'Alert-First + Q&A' : 'Alerts + Surroundings'}</span>
          </button>
        </div>

        <p className="text-xs leading-relaxed text-slate-400">
          {liveAlertsOnly
            ? 'Stays silent on clear paths and speaks immediately only for hazards or direct questions.'
            : engineMode === 'companion'
            ? 'Interrupts immediately for hazards, shares brief orientation on scene changes, and answers spoken questions anytime.'
            : 'Interrupts immediately for hazards, and gives a brief surroundings update only when the scene changes.'}
        </p>
      </div>

      {/* Scan Pace Selector (shown in Low-Data Snapshot Mode) */}
      {engineMode === 'snapshot' ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
            <Radio className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
            <span>Live scan pace</span>
          </span>
          <div role="group" aria-label="Live scan pace" className="flex flex-wrap gap-1.5">
            {CADENCE_OPTIONS.map((opt) => {
              const active = cadenceMs === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeCadence(opt.value)}
                  className={`min-h-[40px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'border-teal-400 bg-teal-400/15 text-teal-200'
                      : 'border-slate-700 bg-[#0E1116] text-slate-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {isLiveWalking && lastDecisionNote ? (
        <p className="text-xs text-slate-400 border-t border-slate-800/80 pt-2.5">
          Audio filter: {lastDecisionNote}
        </p>
      ) : null}
    </section>
  );
}
