import type { AnalysisResult, AnalyzeRequestPayload } from '../types/vision';

export type VisionApiErrorCode =
  | 'RATE_LIMITED'
  | 'QUOTA_EXHAUSTED'
  | 'MISSING_API_KEY'
  | 'AUTH_ERROR'
  | 'NETWORK_ERROR'
  | 'API_ERROR';

export class VisionApiError extends Error {
  readonly status: number;
  readonly code: VisionApiErrorCode;
  readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    options: {
      status: number;
      code: VisionApiErrorCode;
      retryAfterSeconds?: number;
    }
  ) {
    super(message);
    this.name = 'VisionApiError';
    this.status = options.status;
    this.code = options.code;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export interface HealthStatus {
  ok: boolean;
  model: string;
  liveWalkModel?: string;
  fallbackModel?: string;
  aiConfigured: boolean;
}

export async function checkBackendHealth(): Promise<HealthStatus> {
  const response = await fetch('/api/health', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error('VisionMate backend service is unreachable.');
  }

  return (await response.json()) as HealthStatus;
}

export async function analyzeImageWithGemini(
  payload: AnalyzeRequestPayload,
  signal?: AbortSignal
): Promise<AnalysisResult> {
  let response: Response;
  try {
    response = await fetch('/api/analyze', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new VisionApiError(
      'Network connection failed while contacting VisionMate AI. Check your internet connection and try again.',
      { status: 0, code: 'NETWORK_ERROR' }
    );
  }

  const data = (await response.json().catch(() => ({}))) as {
    result?: AnalysisResult;
    error?: string;
    code?: VisionApiErrorCode;
    retryAfterSeconds?: number;
  };

  if (!response.ok || !data.result) {
    const retryHeader = response.headers.get('Retry-After');
    const parsedHeaderRetry = retryHeader ? Number(retryHeader) : undefined;
    const retryAfterSeconds =
      typeof data.retryAfterSeconds === 'number' && Number.isFinite(data.retryAfterSeconds)
        ? data.retryAfterSeconds
        : parsedHeaderRetry && Number.isFinite(parsedHeaderRetry)
        ? parsedHeaderRetry
        : undefined;

    const code: VisionApiErrorCode =
      data.code ??
      (response.status === 429
        ? 'RATE_LIMITED'
        : response.status === 403
        ? 'AUTH_ERROR'
        : 'API_ERROR');

    throw new VisionApiError(
      data.error || `AI analysis failed with status ${response.status}. Please try again.`,
      {
        status: response.status,
        code,
        retryAfterSeconds,
      }
    );
  }

  return data.result;
}
