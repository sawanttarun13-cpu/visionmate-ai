import type { CameraFacingMode, CapturedFrame } from '../types/vision';

const MAX_DIMENSION = 1024;
const JPEG_QUALITY = 0.82;

export interface CameraErrorInfo {
  code:
    | 'UNSUPPORTED'
    | 'PERMISSION_DENIED'
    | 'NO_CAMERA'
    | 'IN_USE'
    | 'UNAVAILABLE';
  message: string;
  guidance: string;
}

export function mapCameraError(err: unknown): CameraErrorInfo {
  const errorName = err instanceof DOMException ? err.name : (err as Error)?.name ?? '';

  if (errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError') {
    return {
      code: 'PERMISSION_DENIED',
      message: 'Camera permission was denied.',
      guidance:
        'Open your browser site settings, allow Camera access for VisionMate AI, and try starting the camera again. You can also upload a photo or choose a sample scene below.',
    };
  }

  if (errorName === 'NotFoundError' || errorName === 'DevicesNotFoundError') {
    return {
      code: 'NO_CAMERA',
      message: 'No camera was detected on this device.',
      guidance:
        'Connect a camera, or use Upload Photo or a Sample Test Scene below to run AI visual analysis.',
    };
  }

  if (errorName === 'NotReadableError' || errorName === 'TrackStartError') {
    return {
      code: 'IN_USE',
      message: 'Your camera appears to be in use by another app.',
      guidance:
        'Close any other apps or browser tabs using the camera, then press Start Camera again.',
    };
  }

  return {
    code: 'UNAVAILABLE',
    message: 'Unable to access the camera right now.',
    guidance:
      'Check your device camera permissions or use Upload Photo / Sample Test Scenes to analyze an image.',
  };
}

export function isCameraSupported(): boolean {
  return Boolean(
    typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function'
  );
}

export async function startCameraStream(
  facingMode: CameraFacingMode
): Promise<MediaStream> {
  if (!isCameraSupported()) {
    const err = new DOMException('Camera API is not supported in this browser.', 'NotSupportedError');
    throw err;
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1280 },
        height: { ideal: 960 },
      },
      audio: false,
    });
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
      return navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
    }
    throw err;
  }
}

export function stopCameraStream(stream: MediaStream | null): void {
  if (!stream) return;
  stream.getTracks().forEach((track) => {
    try {
      track.stop();
    } catch {
      // Ignore already-stopped tracks
    }
  });
}

function compressCanvasToFrame(
  sourceWidth: number,
  sourceHeight: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
  source: CapturedFrame['source'],
  label?: string,
  maxDimension = MAX_DIMENSION,
  quality = JPEG_QUALITY
): CapturedFrame {
  const scale = Math.min(1, maxDimension / Math.max(sourceWidth, sourceHeight, 1));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas context is unavailable for image capture.');
  }

  draw(ctx, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');

  return {
    dataUrl,
    base64,
    mimeType: 'image/jpeg',
    source,
    label,
    capturedAt: new Date().toISOString(),
  };
}

export function captureFrameFromVideo(video: HTMLVideoElement): CapturedFrame {
  const width = video.videoWidth || 1280;
  const height = video.videoHeight || 720;
  if (width === 0 || height === 0) {
    throw new Error('Camera video feed is not ready yet. Please wait a moment and try again.');
  }

  return compressCanvasToFrame(
    width,
    height,
    (ctx, w, h) => {
      ctx.drawImage(video, 0, 0, w, h);
    },
    'camera',
    'Live camera capture'
  );
}

const DIFF_THUMB_W = 24;
const DIFF_THUMB_H = 18;

function extractLumaSignatureFromCanvas(source: HTMLCanvasElement): Uint8Array | undefined {
  try {
    const thumb = document.createElement('canvas');
    thumb.width = DIFF_THUMB_W;
    thumb.height = DIFF_THUMB_H;
    const tctx = thumb.getContext('2d', { willReadFrequently: true });
    if (!tctx) return undefined;
    tctx.drawImage(source, 0, 0, DIFF_THUMB_W, DIFF_THUMB_H);
    const pixels = tctx.getImageData(0, 0, DIFF_THUMB_W, DIFF_THUMB_H).data;
    const sig = new Uint8Array(DIFF_THUMB_W * DIFF_THUMB_H);
    for (let i = 0, p = 0; i < sig.length; i++, p += 4) {
      // Standard Rec. 601 grayscale luma
      sig[i] = Math.round(pixels[p] * 0.299 + pixels[p + 1] * 0.587 + pixels[p + 2] * 0.114);
    }
    return sig;
  } catch {
    return undefined;
  }
}

/**
 * Samples a lightweight frame directly from a live video stream without pausing
 * or freezing the viewfinder, optimized for fast real-time walking alerts.
 */
export function captureLiveSnapshotFromVideo(
  video: HTMLVideoElement
): CapturedFrame | null {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height || video.readyState < 2) {
    return null;
  }

  const scale = Math.min(1, 640 / Math.max(width, height, 1));
  const outW = Math.max(1, Math.round(width * scale));
  const outH = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  ctx.drawImage(video, 0, 0, outW, outH);
  const lumaSignature = extractLumaSignatureFromCanvas(canvas);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
  const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');

  return {
    dataUrl,
    base64,
    mimeType: 'image/jpeg',
    source: 'camera',
    label: 'Live camera stream',
    capturedAt: new Date().toISOString(),
    lumaSignature,
  };
}

export function fileToCompressedFrame(file: File): Promise<CapturedFrame> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (JPEG, PNG, or WebP).'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const frame = compressCanvasToFrame(
          img.naturalWidth || img.width,
          img.naturalHeight || img.height,
          (ctx, w, h) => {
            ctx.drawImage(img, 0, 0, w, h);
          },
          'upload',
          file.name
        );
        resolve(frame);
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read the selected image file.'));
    };
    img.src = objectUrl;
  });
}

export function urlToCompressedFrame(
  url: string,
  label: string
): Promise<CapturedFrame> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const frame = compressCanvasToFrame(
          img.naturalWidth || img.width,
          img.naturalHeight || img.height,
          (ctx, w, h) => {
            ctx.drawImage(img, 0, 0, w, h);
          },
          'sample',
          label
        );
        resolve(frame);
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => {
      reject(new Error('Unable to load the selected sample scene image.'));
    };
    img.src = url;
  });
}
