import { useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Camera,
  CameraOff,
  Footprints,
  Image as ImageIcon,
  Radar,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SwitchCamera,
  Upload,
} from 'lucide-react';
import type {
  AnalysisResult,
  CameraFacingMode,
  CapturedFrame,
  DetectorStatus,
  LiveConnectionState,
  ObstacleDetection,
  SafetyPriority,
} from '../types/vision';
import type { CameraErrorInfo } from '../services/cameraService';
import { SAMPLE_SCENES } from '../data/sampleScenes';
import { computeObjectCoverTransform } from '../utils/obstacleRadar';

interface CameraViewProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  supported: boolean;
  facingMode: CameraFacingMode;
  isInitializing: boolean;
  isActive: boolean;
  isLiveWalking: boolean;
  isLiveCompanion: boolean;
  companionConnectionState: LiveConnectionState;
  isSimulatedWalk: boolean;
  liveResult: AnalysisResult | null;
  capturedFrame: CapturedFrame | null;
  cameraError: CameraErrorInfo | null;
  isAnalyzing: boolean;
  localRadarEnabled: boolean;
  localRadarOverlayVisible: boolean;
  detectorStatus: DetectorStatus;
  radarDetections: ObstacleDetection[];
  radarMediaDimensions: { width: number; height: number };
  radarLastWarning: {
    text: string;
    priority: SafetyPriority;
    timestamp: string;
  } | null;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onSwitchCamera: () => void;
  onCapture: () => void;
  onRetake: () => void;
  onUploadFile: (file: File) => void;
  onSelectSample: (imageUrl: string, label: string) => void;
  onStartSimulatedWalk: () => void;
  onScanPhotoWithRadar: () => void;
  onStartCompanionWithScenes?: () => void;
}

const PRIORITY_COLORS: Record<SafetyPriority, { stroke: string; fill: string }> = {
  HIGH: { stroke: '#F43F5E', fill: 'rgba(244, 63, 94, 0.92)' },
  MEDIUM: { stroke: '#F59E0B', fill: 'rgba(245, 158, 11, 0.92)' },
  LOW: { stroke: '#2DD4BF', fill: 'rgba(45, 212, 191, 0.9)' },
  UNCERTAIN: { stroke: '#94A3B8', fill: 'rgba(148, 163, 184, 0.9)' },
};

export function CameraView({
  videoRef,
  supported,
  facingMode,
  isInitializing,
  isActive,
  isLiveWalking,
  isLiveCompanion,
  companionConnectionState,
  isSimulatedWalk,
  liveResult,
  capturedFrame,
  cameraError,
  isAnalyzing,
  localRadarEnabled,
  localRadarOverlayVisible,
  detectorStatus,
  radarDetections,
  radarMediaDimensions,
  radarLastWarning,
  onStartCamera,
  onStopCamera,
  onSwitchCamera,
  onCapture,
  onRetake,
  onUploadFile,
  onSelectSample,
  onStartSimulatedWalk,
  onScanPhotoWithRadar,
  onStartCompanionWithScenes,
}: CameraViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showSamples, setShowSamples] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file);
    }
    e.target.value = '';
  };

  // Draw crisp, high-contrast Tier-1 obstacle bounding boxes aligned through object-cover geometry
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    const viewport = viewportRef.current;
    if (!canvas || !viewport) return;

    const drawOverlay = () => {
      const rect = viewport.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = Math.max(1, Math.round(rect.width));
      const cssH = Math.max(1, Math.round(rect.height));

      if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
        canvas.width = cssW * dpr;
        canvas.height = cssH * dpr;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      if (!localRadarOverlayVisible || radarDetections.length === 0) {
        return;
      }

      const showMedia = (isActive && !capturedFrame) || Boolean(capturedFrame);
      if (!showMedia) return;

      const mediaW = radarMediaDimensions.width || cssW;
      const mediaH = radarMediaDimensions.height || cssH;
      const transform = computeObjectCoverTransform(cssW, cssH, mediaW, mediaH);

      ctx.font = '600 12px "DM Sans", system-ui, sans-serif';
      ctx.textBaseline = 'top';

      for (const det of radarDetections) {
        const x = transform.offsetX + det.box.x * transform.renderedWidth;
        const y = transform.offsetY + det.box.y * transform.renderedHeight;
        const w = det.box.width * transform.renderedWidth;
        const h = det.box.height * transform.renderedHeight;

        const palette = PRIORITY_COLORS[det.priority] ?? PRIORITY_COLORS.LOW;

        ctx.lineWidth = det.priority === 'HIGH' ? 3 : 2;
        ctx.strokeStyle = palette.stroke;
        ctx.strokeRect(x, y, w, h);

        const tagText = det.approaching
          ? `${det.label} · ${det.zone} · Approaching`
          : `${det.label} · ${det.zone}`;
        const metrics = ctx.measureText(tagText);
        const padX = 7;
        const tagW = metrics.width + padX * 2;
        const tagH = 22;
        const tagX = Math.max(4, Math.min(cssW - tagW - 4, x));
        const tagY = y >= tagH + 4 ? y - tagH - 2 : Math.min(cssH - tagH - 4, y + 4);

        ctx.fillStyle = 'rgba(11, 14, 19, 0.9)';
        ctx.fillRect(tagX, tagY, tagW, tagH);
        ctx.strokeStyle = palette.stroke;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(tagX, tagY, tagW, tagH);

        ctx.fillStyle = det.priority === 'LOW' ? '#2DD4BF' : '#FFFFFF';
        ctx.fillText(tagText, tagX + padX, tagY + 4);
      }
    };

    drawOverlay();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(drawOverlay);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [
    capturedFrame,
    isActive,
    localRadarOverlayVisible,
    radarDetections,
    radarMediaDimensions.height,
    radarMediaDimensions.width,
  ]);

  const livePriority = liveResult?.mode === 'live_walk' ? liveResult.priority : undefined;
  const activeRadarWarning =
    radarLastWarning && (radarLastWarning.priority === 'HIGH' || radarLastWarning.priority === 'MEDIUM')
      ? radarLastWarning
      : null;

  return (
    <section
      aria-label="Camera viewfinder and image capture"
      className="rounded-2xl border border-slate-800 bg-[#161B22] p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-white">Camera View</h2>
          <p className="text-xs text-slate-400">
            {isLiveCompanion
              ? `Live Companion · ${
                  companionConnectionState === 'connected'
                    ? 'Streaming voice + 1 FPS vision'
                    : companionConnectionState === 'connecting'
                    ? 'Connecting...'
                    : 'Reconnecting...'
                }${localRadarEnabled && detectorStatus === 'ready' ? ' · Local Radar active' : ''}`
              : isLiveWalking
              ? `${
                  isSimulatedWalk
                    ? 'Simulated walking test stream'
                    : `Live walking stream · ${
                        facingMode === 'environment' ? 'Rear lens' : 'Front lens'
                      }`
                } · Alert-prioritized`
              : capturedFrame
              ? `Ready to analyze · ${capturedFrame.label || 'Captured image'}`
              : isActive
              ? `Live preview · ${facingMode === 'environment' ? 'Rear lens' : 'Front lens'}`
              : 'Camera is off until you start Live Companion, Live Walking, or open the camera'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isActive ? (
            <>
              <button
                type="button"
                onClick={onSwitchCamera}
                disabled={isInitializing || (isAnalyzing && !isLiveWalking)}
                aria-label={`Switch camera lens. Currently using ${
                  facingMode === 'environment' ? 'rear' : 'front'
                } camera`}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0E1116] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500 hover:text-white transition-colors whitespace-nowrap"
              >
                <SwitchCamera className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{facingMode === 'environment' ? 'Rear' : 'Front'}</span>
              </button>

              <button
                type="button"
                onClick={onStopCamera}
                aria-label="Stop camera stream"
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0E1116] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-rose-400/70 hover:text-rose-200 transition-colors whitespace-nowrap"
              >
                <CameraOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Stop</span>
              </button>
            </>
          ) : null}
        </div>
      </div>

      {/* Main viewfinder frame */}
      <div
        ref={viewportRef}
        className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-slate-800 bg-[#0B0E13]"
        data-testid="camera-viewport"
      >
        {isActive && !capturedFrame ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            aria-label="Live camera preview"
            className="h-full w-full object-cover"
          />
        ) : capturedFrame ? (
          <img
            src={capturedFrame.dataUrl}
            alt={
              capturedFrame.label
                ? `Active scene frame: ${capturedFrame.label}`
                : 'Captured scene preview'
            }
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-700/80 bg-[#161B22]">
              <Camera className="h-7 w-7 text-teal-300" aria-hidden="true" />
            </div>
            <p className="text-base font-semibold text-white">
              {isInitializing ? 'Requesting camera access...' : 'Camera Preview Off'}
            </p>
            <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-400">
              Start Live Companion for hands-free voice + vision guidance with local obstacle
              radar, or upload/select a photo below.
            </p>
          </div>
        )}

        {/* High-contrast Tier-1 on-device bounding box canvas */}
        <canvas
          ref={overlayCanvasRef}
          aria-hidden="true"
          data-testid="radar-overlay-canvas"
          className="pointer-events-none absolute inset-0 h-full w-full"
        />

        {/* Live Companion or Live Walking Alert HUD Overlay */}
        {isLiveCompanion ? (
          <div
            data-testid="live-companion-hud"
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent p-3.5 sm:p-4 space-y-1"
          >
            <div className="flex items-center gap-2 text-xs font-bold">
              {activeRadarWarning?.priority === 'HIGH' ? (
                <>
                  <AlertOctagon className="h-4 w-4 text-rose-400 shrink-0" aria-hidden="true" />
                  <span className="text-rose-300">LOCAL RADAR · HIGH PRIORITY</span>
                </>
              ) : activeRadarWarning?.priority === 'MEDIUM' ? (
                <>
                  <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0" aria-hidden="true" />
                  <span className="text-amber-200">LOCAL RADAR · CAUTION</span>
                </>
              ) : (
                <>
                  <Radio className="h-4 w-4 text-teal-300 shrink-0" aria-hidden="true" />
                  <span className="text-teal-200">LIVE COMPANION · VOICE + VISION</span>
                </>
              )}
            </div>
            <p className="text-xs sm:text-sm font-medium text-white line-clamp-2">
              {activeRadarWarning
                ? activeRadarWarning.text
                : radarDetections.length > 0
                ? `Tracking ${radarDetections.length} object${
                    radarDetections.length === 1 ? '' : 's'
                  } locally · Speak any question anytime`
                : 'Streaming live camera and listening hands-free for hazards or questions...'}
            </p>
          </div>
        ) : isLiveWalking ? (
          <div
            data-testid="live-walk-hud"
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent p-3.5 sm:p-4 space-y-1"
          >
            <div className="flex items-center gap-2 text-xs font-bold">
              {livePriority === 'HIGH' ? (
                <>
                  <AlertOctagon className="h-4 w-4 text-rose-400 shrink-0" aria-hidden="true" />
                  <span className="text-rose-300">HIGH PRIORITY ALERT</span>
                </>
              ) : livePriority === 'MEDIUM' ? (
                <>
                  <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0" aria-hidden="true" />
                  <span className="text-amber-200">CAUTION · OBSTACLE NEARBY</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4 text-teal-300 shrink-0" aria-hidden="true" />
                  <span className="text-teal-200">LIVE WALKING · MONITORING AHEAD</span>
                </>
              )}
            </div>
            <p className="text-xs sm:text-sm font-medium text-white line-clamp-2">
              {liveResult?.mode === 'live_walk'
                ? liveResult.speak_response
                : 'Scanning live view for steps, floor obstacles, and immediate hazards...'}
            </p>
          </div>
        ) : capturedFrame ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-4 py-3">
            <p className="text-xs font-medium text-slate-200">
              {radarDetections.length > 0
                ? `Local Radar spotted ${radarDetections.length} object${
                    radarDetections.length === 1 ? '' : 's'
                  } · Follow-up actions use this photo`
                : 'Captured frame active — run AI analysis or Scan with Local Radar below.'}
            </p>
          </div>
        ) : isActive ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent px-4 py-3">
            <p className="text-xs font-medium text-slate-200">
              Live camera ready — start Live Companion below, or Capture Single Frame.
            </p>
          </div>
        ) : null}
      </div>

      {/* Camera error banner with actionable recovery */}
      {cameraError ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/50 bg-amber-950/30 p-3.5 text-sm text-amber-100 space-y-2.5"
        >
          <p className="font-semibold">{cameraError.message}</p>
          <p className="text-xs leading-relaxed text-amber-200/90">
            {cameraError.guidance}
          </p>
          <div className="flex flex-wrap gap-2">
            {onStartCompanionWithScenes ? (
              <button
                type="button"
                onClick={onStartCompanionWithScenes}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-teal-400/60 bg-teal-500/15 px-3.5 py-2 text-xs font-semibold text-teal-200 hover:bg-teal-500/25"
              >
                <Radio className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Start Voice Companion with Test Scene</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onStartSimulatedWalk}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-600 bg-[#0E1116] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-teal-400"
            >
              <Footprints className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Try Simulated Walking Stream (Test Scenes)</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Camera controls row */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {!isActive && !capturedFrame ? (
          <button
            type="button"
            onClick={onStartCamera}
            disabled={!supported || isInitializing}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-teal-400/60 bg-teal-500/15 px-4 py-3 text-sm font-semibold text-teal-200 hover:bg-teal-500/25 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <Camera className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{isInitializing ? 'Starting Camera...' : 'Open Live Camera'}</span>
          </button>
        ) : isActive && !capturedFrame ? (
          <button
            type="button"
            onClick={onCapture}
            disabled={(isAnalyzing && !isLiveWalking) || isLiveCompanion}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-600 bg-[#0E1116] px-4 py-3 text-sm font-semibold text-white hover:border-teal-400 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <Camera className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Capture Single Frame</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onRetake}
            disabled={isAnalyzing && !isLiveWalking}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-600 bg-[#0E1116] px-4 py-3 text-sm font-semibold text-white hover:border-teal-400 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {isActive ? (
              <>
                <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Return to Live View</span>
              </>
            ) : (
              <>
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Clear Photo</span>
              </>
            )}
          </button>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isAnalyzing && !isLiveWalking}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#0E1116] px-3 py-3 text-sm font-semibold text-slate-200 hover:border-slate-500 hover:text-white transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Upload Photo</span>
          </button>

          <button
            type="button"
            aria-expanded={showSamples}
            onClick={() => setShowSamples((prev) => !prev)}
            disabled={isAnalyzing && !isLiveWalking}
            className={`min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-semibold transition-colors disabled:opacity-50 whitespace-nowrap ${
              showSamples
                ? 'border-teal-400/70 bg-teal-400/10 text-teal-200'
                : 'border-slate-700 bg-[#0E1116] text-slate-200 hover:border-slate-500 hover:text-white'
            }`}
          >
            <ImageIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Test Scenes</span>
          </button>
        </div>
      </div>

      {/* Camera-free Local Radar evaluation button when a photo or Test Scene is loaded */}
      {capturedFrame ? (
        <button
          type="button"
          onClick={onScanPhotoWithRadar}
          disabled={detectorStatus === 'loading'}
          data-testid="scan-photo-radar-btn"
          className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-teal-400/50 bg-[#0E1116] px-4 py-2.5 text-sm font-semibold text-teal-200 hover:border-teal-400 hover:bg-[#131C24] transition-colors disabled:opacity-50"
        >
          <Radar className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {detectorStatus === 'loading'
              ? 'Loading On-Device Obstacle Detector...'
              : 'Scan Current Photo with Local Radar (<100ms)'}
          </span>
        </button>
      ) : null}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        capture="environment"
        onChange={handleFileChange}
        className="sr-only"
        aria-label="Upload an image from your device for AI analysis"
      />

      {/* Optional sample test photos tray + Simulated Walking Stream */}
      {showSamples ? (
        <div
          className="rounded-xl border border-slate-800 bg-[#0E1116] p-3.5 space-y-3"
          aria-label="Sample test scenes for evaluation without a camera"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-300">
              Sample Test Photos (Works with Gemini AI &amp; Local Radar)
            </p>
            <button
              type="button"
              onClick={() => setShowSamples(false)}
              className="text-xs font-medium text-slate-400 hover:text-white underline"
            >
              Hide
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowSamples(false);
              onStartSimulatedWalk();
            }}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-teal-400/60 bg-teal-500/15 px-4 py-2.5 text-xs font-bold text-teal-200 hover:bg-teal-500/25 transition-colors"
          >
            <Footprints className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Simulate Live Walking Stream (Cycles All 3 Scenes)</span>
          </button>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {SAMPLE_SCENES.map((scene) => (
              <button
                key={scene.id}
                type="button"
                onClick={() => {
                  onSelectSample(scene.imageUrl, scene.title);
                  setShowSamples(false);
                }}
                className="group overflow-hidden rounded-xl border border-slate-800 bg-[#161B22] text-left hover:border-teal-400/70 transition-colors focus-visible:border-teal-400"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-slate-900">
                  <img
                    src={scene.imageUrl}
                    alt={scene.alt}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                  />
                </div>
                <div className="p-2.5">
                  <p className="text-xs font-semibold text-white">{scene.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400 line-clamp-2">
                    {scene.description}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
