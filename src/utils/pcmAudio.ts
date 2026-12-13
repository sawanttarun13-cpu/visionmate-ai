export const TARGET_MIC_SAMPLE_RATE = 16_000;
export const LIVE_OUTPUT_SAMPLE_RATE = 24_000;

/**
 * Downsamples mono Float32 PCM audio from an arbitrary hardware sample rate (e.g. 48kHz or 44.1kHz)
 * to 16kHz using linear-interpolated bucket averaging to avoid aliasing before Gemini Live streaming.
 */
export function downsampleFloat32To16kHz(
  samples: Float32Array,
  inputSampleRate: number
): Float32Array {
  if (samples.length === 0) return new Float32Array(0);
  if (!Number.isFinite(inputSampleRate) || inputSampleRate <= 0 || inputSampleRate === TARGET_MIC_SAMPLE_RATE) {
    return samples;
  }

  if (inputSampleRate < TARGET_MIC_SAMPLE_RATE) {
    // Linear upsample if hardware rate is below 16kHz
    const ratio = inputSampleRate / TARGET_MIC_SAMPLE_RATE;
    const outLength = Math.max(1, Math.round(samples.length / ratio));
    const output = new Float32Array(outLength);
    for (let i = 0; i < outLength; i++) {
      const srcPos = i * ratio;
      const idx = Math.floor(srcPos);
      const frac = srcPos - idx;
      const s0 = samples[Math.min(idx, samples.length - 1)];
      const s1 = samples[Math.min(idx + 1, samples.length - 1)];
      output[i] = s0 + (s1 - s0) * frac;
    }
    return output;
  }

  const sampleRateRatio = inputSampleRate / TARGET_MIC_SAMPLE_RATE;
  const outLength = Math.max(1, Math.floor(samples.length / sampleRateRatio));
  const output = new Float32Array(outLength);

  let offsetBuffer = 0;
  for (let i = 0; i < outLength; i++) {
    const nextOffsetBuffer = Math.min(samples.length, Math.round((i + 1) * sampleRateRatio));
    let accum = 0;
    let count = 0;
    for (let j = offsetBuffer; j < nextOffsetBuffer; j++) {
      accum += samples[j];
      count++;
    }
    output[i] = count > 0 ? accum / count : samples[Math.min(offsetBuffer, samples.length - 1)];
    offsetBuffer = nextOffsetBuffer;
  }

  return output;
}

/**
 * Converts normalized Float32 audio samples (-1.0..1.0) into 16-bit signed little-endian PCM bytes.
 */
export function float32ToPcm16Bytes(samples: Float32Array): Uint8Array {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(i * 2, int16, true);
  }
  return bytes;
}

/**
 * Decodes 16-bit signed little-endian PCM bytes into normalized Float32 samples (-1.0..1.0).
 */
export function pcm16BytesToFloat32(bytes: Uint8Array): Float32Array {
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    float32[i] = int16 / 32768;
  }
  return float32;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined' && typeof btoa !== 'function') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const cleaned = base64.trim();
  if (!cleaned) return new Uint8Array(0);
  if (typeof Buffer !== 'undefined' && typeof atob !== 'function') {
    return new Uint8Array(Buffer.from(cleaned, 'base64'));
  }
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeFloat32Pcm16Base64(
  samples: Float32Array,
  inputSampleRate = TARGET_MIC_SAMPLE_RATE
): string {
  const resampled = downsampleFloat32To16kHz(samples, inputSampleRate);
  const pcmBytes = float32ToPcm16Bytes(resampled);
  return bytesToBase64(pcmBytes);
}

export function decodeBase64Pcm16ToFloat32(base64: string): Float32Array {
  const bytes = base64ToBytes(base64);
  return pcm16BytesToFloat32(bytes);
}

/**
 * Computes normalized RMS amplitude in [0, 1] for driving real audio activity bars.
 */
export function computeAudioRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSquares = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sumSquares += s * s;
  }
  const rms = Math.sqrt(sumSquares / samples.length);
  // Boost quiet speech slightly so normal conversational speech fills the meter naturally
  return Math.min(1, Math.max(0, rms * 3.5));
}
