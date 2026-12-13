import { useCallback, useEffect, useRef, useState } from 'react';
import type { CameraFacingMode, CapturedFrame } from '../types/vision';
import {
  captureFrameFromVideo,
  captureLiveSnapshotFromVideo,
  fileToCompressedFrame,
  isCameraSupported,
  mapCameraError,
  startCameraStream,
  stopCameraStream,
  urlToCompressedFrame,
  type CameraErrorInfo,
} from '../services/cameraService';

export interface UseCameraOptions {
  initialFacingMode: CameraFacingMode;
  onAnnounce?: (message: string) => void;
}

export function useCamera({ initialFacingMode, onAnnounce }: UseCameraOptions) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<CameraFacingMode>(initialFacingMode);
  const [isInitializing, setIsInitializing] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [capturedFrame, setCapturedFrame] = useState<CapturedFrame | null>(null);
  const [cameraError, setCameraError] = useState<CameraErrorInfo | null>(null);

  const supported = isCameraSupported();

  useEffect(() => {
    setFacingMode(initialFacingMode);
  }, [initialFacingMode]);

  const stopCamera = useCallback(
    (announce = true) => {
      stopCameraStream(streamRef.current);
      streamRef.current = null;
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      setIsActive(false);
      setIsInitializing(false);
      if (announce) {
        onAnnounce?.('Camera stopped.');
      }
    },
    [onAnnounce]
  );

  const startCamera = useCallback(
    async (overrideFacing?: CameraFacingMode): Promise<boolean> => {
      const targetFacing = overrideFacing ?? facingMode;
      setCameraError(null);
      setIsInitializing(true);
      onAnnounce?.('Initializing camera.');

      stopCameraStream(streamRef.current);
      streamRef.current = null;

      try {
        const stream = await startCameraStream(targetFacing);
        streamRef.current = stream;
        setCapturedFrame(null);
        setIsActive(true);
        setIsInitializing(false);
        onAnnounce?.(
          `Camera activated using ${targetFacing === 'environment' ? 'rear' : 'front'} lens.`
        );
        return true;
      } catch (err) {
        const mapped = mapCameraError(err);
        setCameraError(mapped);
        setIsActive(false);
        setIsInitializing(false);
        onAnnounce?.(`${mapped.message} ${mapped.guidance}`);
        return false;
      }
    },
    [facingMode, onAnnounce]
  );

  // Attach MediaStream once the <video> element is mounted/visible
  useEffect(() => {
    const videoEl = videoRef.current;
    if (isActive && !capturedFrame && videoEl && streamRef.current) {
      videoEl.srcObject = streamRef.current;
      videoEl.play().catch(() => {
        // Autoplay promise handled by muted + playsInline
      });
    }
  }, [isActive, capturedFrame]);

  // Ensure camera tracks are always released on unmount
  useEffect(() => {
    return () => {
      stopCameraStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  const switchCamera = useCallback(async () => {
    const nextFacing: CameraFacingMode =
      facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    if (isActive) {
      await startCamera(nextFacing);
    } else {
      onAnnounce?.(
        `Preferred lens switched to ${nextFacing === 'environment' ? 'rear' : 'front'} camera.`
      );
    }
  }, [facingMode, isActive, onAnnounce, startCamera]);

  const captureFrame = useCallback((): CapturedFrame | null => {
    if (!videoRef.current || !isActive) {
      return null;
    }
    try {
      const frame = captureFrameFromVideo(videoRef.current);
      setCapturedFrame(frame);
      setCameraError(null);
      onAnnounce?.('Image captured and ready for analysis.');
      return frame;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to capture frame.';
      setCameraError({
        code: 'UNAVAILABLE',
        message: msg,
        guidance: 'Wait for the camera preview to stabilize and press Capture again.',
      });
      onAnnounce?.(msg);
      return null;
    }
  }, [isActive, onAnnounce]);

  /**
   * Captures a lightweight snapshot directly from the live video stream WITHOUT
   * freezing the preview into capturedFrame — designed for continuous Live Walking Mode.
   */
  const sampleLiveFrame = useCallback((): CapturedFrame | null => {
    if (!videoRef.current || !isActive) {
      return null;
    }
    try {
      return captureLiveSnapshotFromVideo(videoRef.current);
    } catch {
      return null;
    }
  }, [isActive]);

  const retake = useCallback(() => {
    setCapturedFrame(null);
    setCameraError(null);
    if (isActive) {
      onAnnounce?.('Returned to live camera preview.');
    } else {
      onAnnounce?.('Cleared captured photo.');
    }
  }, [isActive, onAnnounce]);

  const loadFromFile = useCallback(
    async (file: File): Promise<CapturedFrame | null> => {
      setCameraError(null);
      try {
        const frame = await fileToCompressedFrame(file);
        setCapturedFrame(frame);
        onAnnounce?.(`Loaded photo ${file.name} for analysis.`);
        return frame;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not load image file.';
        setCameraError({
          code: 'UNAVAILABLE',
          message: msg,
          guidance: 'Select a standard JPEG, PNG, or WebP photo.',
        });
        onAnnounce?.(msg);
        return null;
      }
    },
    [onAnnounce]
  );

  const loadSampleScene = useCallback(
    async (imageUrl: string, label: string): Promise<CapturedFrame | null> => {
      setCameraError(null);
      try {
        const frame = await urlToCompressedFrame(imageUrl, label);
        setCapturedFrame(frame);
        onAnnounce?.(`Loaded sample test photo: ${label}.`);
        return frame;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not load sample image.';
        setCameraError({
          code: 'UNAVAILABLE',
          message: msg,
          guidance: 'Try uploading an image or starting your camera.',
        });
        onAnnounce?.(msg);
        return null;
      }
    },
    [onAnnounce]
  );

  return {
    videoRef,
    supported,
    facingMode,
    isInitializing,
    isActive,
    capturedFrame,
    cameraError,
    startCamera,
    stopCamera,
    switchCamera,
    captureFrame,
    sampleLiveFrame,
    retake,
    loadFromFile,
    loadSampleScene,
    clearError: () => setCameraError(null),
  };
}
