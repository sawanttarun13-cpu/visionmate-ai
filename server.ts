import 'dotenv/config';
import { createHash } from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type LiveServerMessage,
  type Session,
} from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import type { AnalysisResult, CompanionVoiceName } from './src/types/vision.ts';
import {
  buildSystemInstruction,
  buildUserPrompt,
  validateAnalyzePayload,
} from './src/utils/promptBuilder.ts';
import { parseGeminiAnalysisResponse } from './src/utils/aiResponseParser.ts';
import {
  GEMINI_GENERAL_MODEL,
  GEMINI_HIGH_THROUGHPUT_MODEL,
  classifyGeminiError,
  formatRetryWait,
  selectCandidateModels,
} from './src/utils/geminiRateLimit.ts';
import {
  GEMINI_LIVE_MODEL,
  MIN_LIVE_VIDEO_INTERVAL_MS,
  buildLiveCompanionSystemInstruction,
  validateClientLiveMessage,
  type ServerLiveMessage,
} from './src/utils/liveProtocol.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DEDUPE_CACHE_TTL_MS = 15_000;
const MAX_CACHE_ENTRIES = 30;

// Tracks per-model cooldown timestamps when a model hits 429 rate/quota limits
const modelCooldownUntil = new Map<string, number>();

// Short-lived deduplication cache so identical frames/prompts within 15s don't burn quota
const recentResultCache = new Map<string, { expiresAt: number; result: AnalysisResult }>();

function isApiKeyConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function getGeminiClient(): GoogleGenAI | null {
  if (!isApiKeyConfigured()) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getGeminiLiveClient(): GoogleGenAI | null {
  if (!isApiKeyConfigured()) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      apiVersion: 'v1beta',
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sendWsMessage(ws: WebSocket, payload: ServerLiveMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function mapLiveErrorPayload(err: unknown): { code: string; message: string } {
  const classified = classifyGeminiError(err);
  if (classified.isAuthError) {
    return {
      code: 'AUTH_ERROR',
      message:
        'The configured Gemini API key was rejected for Live Companion. Please verify GEMINI_API_KEY.',
    };
  }
  if (classified.isRateLimit) {
    if (classified.isDailyQuota) {
      return {
        code: 'QUOTA_EXHAUSTED',
        message:
          'Daily Gemini Live quota is currently exhausted. Switch to Low-Data Snapshot Mode or check your API billing plan.',
      };
    }
    const waitText = classified.retryAfterSeconds
      ? formatRetryWait(classified.retryAfterSeconds)
      : 'a few seconds';
    return {
      code: 'RATE_LIMITED',
      message: `Live Companion is briefly rate-limited. Wait ${waitText} or switch to Low-Data Snapshot Mode.`,
    };
  }
  if (classified.isNotFound) {
    return {
      code: 'MODEL_UNAVAILABLE',
      message: `Live model ${GEMINI_LIVE_MODEL} is unavailable on this API key right now.`,
    };
  }
  return {
    code: 'LIVE_API_ERROR',
    message:
      classified.rawMessage && classified.rawMessage !== 'Unknown error'
        ? `Live Companion error: ${classified.rawMessage}`
        : 'Live Companion connection failed. Try reconnecting or switch to Snapshot Mode.',
  };
}

function buildCacheKey(params: {
  mode: string;
  detailLevel?: string;
  alertsOnly?: boolean;
  question?: string;
  targetObject?: string;
  imageBase64: string;
}): string {
  const hash = createHash('sha256');
  hash.update(params.mode);
  hash.update('|');
  hash.update(params.detailLevel ?? '');
  hash.update('|');
  hash.update(String(Boolean(params.alertsOnly)));
  hash.update('|');
  hash.update(params.question ?? '');
  hash.update('|');
  hash.update(params.targetObject ?? '');
  hash.update('|');
  hash.update(params.imageBase64);
  return hash.digest('hex');
}

function storeCachedResult(key: string, result: AnalysisResult): void {
  const now = Date.now();
  // Prune expired entries first
  for (const [k, entry] of recentResultCache.entries()) {
    if (entry.expiresAt <= now) {
      recentResultCache.delete(k);
    }
  }
  if (recentResultCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = recentResultCache.keys().next().value;
    if (oldestKey) {
      recentResultCache.delete(oldestKey);
    }
  }
  recentResultCache.set(key, { expiresAt: now + DEDUPE_CACHE_TTL_MS, result });
}

const ANALYSIS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    mode: {
      type: Type.STRING,
      description: 'The requested analysis mode.',
    },
    summary: {
      type: Type.STRING,
      description: 'Clear natural-language visual response matched to the requested mode and detail level.',
    },
    observations: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Ordered list of concise visual observations or key objects.',
    },
    potential_hazards: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Visually apparent obstacles or hazards if any are seen.',
    },
    priority: {
      type: Type.STRING,
      description: 'For safety_scan and live_walk: HIGH, MEDIUM, LOW, or UNCERTAIN.',
    },
    scene_changed: {
      type: Type.BOOLEAN,
      description: 'For live_walk: true if a new hazard, doorway, or meaningful scene change appeared since the previous summary.',
    },
    should_interrupt: {
      type: Type.BOOLEAN,
      description: 'For live_walk: true if this alert should immediately interrupt ongoing narration (HIGH or MEDIUM hazard).',
    },
    extracted_text: {
      type: Type.STRING,
      description: 'For read_text mode: verbatim readable text extracted from the image.',
    },
    object_found: {
      type: Type.BOOLEAN,
      description: 'For find_object mode: true only if the requested item is clearly visible.',
    },
    confidence_note: {
      type: Type.STRING,
      description: 'Short note about lighting, blur, cropping, or visual limitations.',
    },
    speak_response: {
      type: Type.STRING,
      description: 'Natural, clear spoken response ready for text-to-speech playback.',
    },
  },
  required: ['mode', 'summary', 'observations', 'potential_hazards', 'confidence_note', 'speak_response'],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      model: GEMINI_GENERAL_MODEL,
      liveWalkModel: GEMINI_HIGH_THROUGHPUT_MODEL,
      liveModel: GEMINI_LIVE_MODEL,
      fallbackModel: GEMINI_HIGH_THROUGHPUT_MODEL,
      aiConfigured: isApiKeyConfigured(),
    });
  });

  app.post('/api/analyze', async (req, res) => {
    const validation = validateAnalyzePayload(req.body);
    if (!validation.valid || !validation.sanitized) {
      res.status(400).json({ error: validation.error || 'Invalid request payload.' });
      return;
    }

    const payload = validation.sanitized;
    const ai = getGeminiClient();

    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in AI Studio Settings > Secrets to enable live AI image analysis.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    // Serve identical frame + prompt within 15 seconds from cache to conserve quota
    const cacheKey = buildCacheKey(payload);
    const cached = recentResultCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({
        result: {
          ...cached.result,
          timestamp: new Date().toISOString(),
        },
        cached: true,
      });
      return;
    }

    const systemInstruction = buildSystemInstruction(
      payload.mode,
      payload.detailLevel,
      payload.alertsOnly
    );
    const promptText = buildUserPrompt(payload);
    const candidateModels = selectCandidateModels(
      payload.mode,
      modelCooldownUntil,
      Date.now()
    );

    let lastError: unknown;
    let sawRateLimit = false;
    let allDailyQuota = true;
    let minRetrySeconds: number | null = null;

    for (const model of candidateModels) {
      const maxAttempts = 2;
      let shouldTryNextModel = false;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const response = await ai.models.generateContent({
            model,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: payload.mimeType,
                    data: payload.imageBase64,
                  },
                },
                {
                  text: promptText,
                },
              ],
            },
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: ANALYSIS_RESPONSE_SCHEMA,
              ...(model === GEMINI_GENERAL_MODEL && payload.mode === 'live_walk'
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
            },
          });

          modelCooldownUntil.delete(model);

          const rawText = response.text ?? '';
          const normalized = parseGeminiAnalysisResponse(rawText, {
            mode: payload.mode,
            detailLevel: payload.detailLevel,
            userQuestion: payload.question,
            targetObject: payload.targetObject,
          });

          storeCachedResult(cacheKey, normalized);
          res.json({ result: normalized, model });
          return;
        } catch (err) {
          lastError = err;
          const classified = classifyGeminiError(err);

          if (classified.isAuthError) {
            allDailyQuota = false;
            shouldTryNextModel = false;
            break;
          }

          if (classified.isRateLimit) {
            sawRateLimit = true;
            if (!classified.isDailyQuota) {
              allDailyQuota = false;
            }
            const retrySecs = classified.retryAfterSeconds ?? (classified.isDailyQuota ? 1800 : 20);
            if (minRetrySeconds === null || retrySecs < minRetrySeconds) {
              minRetrySeconds = retrySecs;
            }
            const cooldownSeconds = classified.isDailyQuota
              ? Math.min(Math.max(retrySecs, 300), 3600)
              : Math.min(Math.max(retrySecs, 15), 120);
            modelCooldownUntil.set(model, Date.now() + cooldownSeconds * 1000);

            console.warn(
              `[VisionMate /api/analyze] Model ${model} hit ${
                classified.isDailyQuota ? 'daily quota' : 'rate limit'
              } (cooldown ${cooldownSeconds}s); failing over if another model is available.`
            );
            shouldTryNextModel = true;
            break;
          }

          if (classified.isNotFound) {
            allDailyQuota = false;
            modelCooldownUntil.set(model, Date.now() + 600_000);
            shouldTryNextModel = true;
            break;
          }

          allDailyQuota = false;
          if (attempt < maxAttempts && classified.isTransient) {
            await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
            continue;
          }

          shouldTryNextModel = true;
          break;
        }
      }

      if (!shouldTryNextModel) {
        break;
      }
    }

    const finalClassified = classifyGeminiError(lastError);
    let statusCode = 502;
    let code = 'API_ERROR';
    let userMessage = 'Unable to analyze the image right now. Please try again.';
    let retryAfterSeconds: number | undefined;

    if (finalClassified.isAuthError) {
      statusCode = 403;
      code = 'AUTH_ERROR';
      userMessage =
        'The configured Gemini API key was rejected. Please verify GEMINI_API_KEY in Settings > Secrets.';
    } else if (sawRateLimit || finalClassified.isRateLimit) {
      statusCode = 429;
      retryAfterSeconds = minRetrySeconds ?? finalClassified.retryAfterSeconds ?? 30;
      res.setHeader('Retry-After', String(retryAfterSeconds));

      if (allDailyQuota) {
        code = 'QUOTA_EXHAUSTED';
        userMessage =
          'The free-tier AI quota is currently exhausted. Upgrading to a billing-enabled API key in Settings > Secrets increases quota, or you can try again later.';
      } else {
        code = 'RATE_LIMITED';
        userMessage = `The AI service is briefly rate-limited. Please wait ${formatRetryWait(
          retryAfterSeconds
        )} and try again.`;
      }
    } else if (finalClassified.isNotFound) {
      statusCode = 502;
      userMessage = 'The configured AI model is unavailable right now.';
    }

    console.error('[VisionMate /api/analyze error]', finalClassified.rawMessage);
    res.status(statusCode).json({
      error: userMessage,
      code,
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    });
  });

  const distPath = path.resolve(__dirname, 'dist');
  const distIndexPath = path.join(distPath, 'index.html');
  const hasBuiltDist = fs.existsSync(distIndexPath);
  const isExplicitDev =
    process.env.NODE_ENV === 'development' ||
    process.env.npm_lifecycle_event === 'dev';
  const useProductionStatic =
    process.env.NODE_ENV === 'production' ||
    process.env.npm_lifecycle_event === 'start' ||
    (!isExplicitDev && hasBuiltDist);

  if (!useProductionStatic) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      if (fs.existsSync(distIndexPath)) {
        res.sendFile(distIndexPath);
      } else {
        res.status(503).send('Application build artifacts are missing.');
      }
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const reqUrl = new URL(
        request.url ?? '/',
        `http://${request.headers.host || 'localhost'}`
      );
      if (reqUrl.pathname === '/ws/live') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    let geminiSession: Session | null = null;
    let isConnecting = false;
    let isClosed = false;
    let lastVideoSentAt = 0;
    let lastFrameHash = '';
    let isModelTurnActive = false;
    let pendingVideoFrame: { data: string; mimeType: string } | null = null;
    let activeVoice: CompanionVoiceName = 'Zephyr';
    let activeAlertsOnly = false;
    let errorSent = false;

    const pushVideoFrameToSession = (data: string, mimeType: string) => {
      if (!geminiSession || isClosed) return;
      const hash = createHash('sha256').update(data).digest('hex');
      if (hash === lastFrameHash) {
        return;
      }
      if (isModelTurnActive) {
        pendingVideoFrame = { data, mimeType };
        return;
      }
      lastFrameHash = hash;
      pendingVideoFrame = null;
      try {
        geminiSession.sendClientContent({
          turns: [
            {
              role: 'user',
              parts: [{ inlineData: { data, mimeType } }],
            },
          ],
          turnComplete: false,
        });
      } catch (err) {
        console.warn('[VisionMate /ws/live video forward error]', err);
      }
    };

    const flushPendingVideoFrame = () => {
      if (!pendingVideoFrame || isModelTurnActive || !geminiSession || isClosed) {
        return;
      }
      const next = pendingVideoFrame;
      pendingVideoFrame = null;
      pushVideoFrameToSession(next.data, next.mimeType);
    };

    const cleanup = () => {
      if (isClosed) return;
      isClosed = true;
      isConnecting = false;
      if (geminiSession) {
        try {
          geminiSession.close();
        } catch {
          // Ignore close errors on already-closed sessions
        }
        geminiSession = null;
      }
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        try {
          ws.close();
        } catch {
          // Ignore
        }
      }
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);

    ws.on('message', async (rawData) => {
      if (isClosed) return;

      let parsed: unknown;
      try {
        const text =
          typeof rawData === 'string' ? rawData : rawData.toString('utf8');
        parsed = JSON.parse(text);
      } catch {
        sendWsMessage(ws, {
          type: 'error',
          code: 'BAD_MESSAGE',
          message: 'WebSocket payload must be valid JSON.',
        });
        return;
      }

      const validation = validateClientLiveMessage(parsed);
      if (!validation.valid || !validation.message) {
        sendWsMessage(ws, {
          type: 'error',
          code: 'VALIDATION_ERROR',
          message: validation.error || 'Invalid Live WebSocket message.',
        });
        return;
      }

      const msg = validation.message;

      if (msg.type === 'stop') {
        cleanup();
        return;
      }

      if (msg.type === 'init') {
        if (geminiSession || isConnecting) {
          return;
        }

        const ai = getGeminiLiveClient();
        if (!ai) {
          sendWsMessage(ws, {
            type: 'error',
            code: 'MISSING_API_KEY',
            message:
              'Gemini API key is not configured on the server. Add GEMINI_API_KEY in .env or Settings > Secrets to use Live Companion.',
          });
          return;
        }

        isConnecting = true;
        activeVoice = msg.voiceName;
        activeAlertsOnly = msg.alertsOnly;

        let setupCompleteReceived = false;
        let readySent = false;

        const maybeEmitReady = () => {
          if (setupCompleteReceived && geminiSession && !readySent && !isClosed) {
            readySent = true;
            sendWsMessage(ws, {
              type: 'ready',
              model: GEMINI_LIVE_MODEL,
              voiceName: activeVoice,
            });
            if (msg.greeting) {
              try {
                geminiSession.sendRealtimeInput({
                  text: 'Briefly say in one calm sentence: "Live Companion ready. I will watch for hazards ahead and listen for your questions."',
                });
              } catch {
                // Ignore if closed immediately
              }
            }
          }
        };

        try {
          const session = await ai.live.connect({
            model: GEMINI_LIVE_MODEL,
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: activeVoice },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              contextWindowCompression: { slidingWindow: {} },
              systemInstruction: buildLiveCompanionSystemInstruction(activeAlertsOnly),
            },
            callbacks: {
              onmessage: (liveMsg: LiveServerMessage) => {
                if (isClosed) return;

                if (liveMsg.setupComplete) {
                  setupCompleteReceived = true;
                  maybeEmitReady();
                }

                const sc = liveMsg.serverContent;
                if (sc) {
                  if (sc.interrupted) {
                    isModelTurnActive = false;
                    sendWsMessage(ws, { type: 'interrupted' });
                    flushPendingVideoFrame();
                  }

                  if (sc.inputTranscription?.text) {
                    const finished = Boolean(
                      (sc.inputTranscription as { finished?: boolean }).finished
                    );
                    sendWsMessage(ws, {
                      type: 'input_transcript',
                      text: sc.inputTranscription.text,
                      isFinal: finished,
                    });
                  }

                  if (sc.outputTranscription?.text) {
                    isModelTurnActive = true;
                    const finished = Boolean(
                      (sc.outputTranscription as { finished?: boolean }).finished
                    );
                    sendWsMessage(ws, {
                      type: 'output_transcript',
                      text: sc.outputTranscription.text,
                      isFinal: finished,
                    });
                  }

                  if (sc.modelTurn?.parts) {
                    isModelTurnActive = true;
                    for (const part of sc.modelTurn.parts) {
                      if (
                        part.inlineData?.data &&
                        part.inlineData.mimeType?.startsWith('audio/')
                      ) {
                        sendWsMessage(ws, {
                          type: 'audio',
                          data: part.inlineData.data,
                          mimeType: part.inlineData.mimeType,
                        });
                      }
                    }
                  }

                  if (sc.turnComplete) {
                    isModelTurnActive = false;
                    sendWsMessage(ws, { type: 'turn_complete' });
                    flushPendingVideoFrame();
                  }
                }

                if (liveMsg.goAway) {
                  sendWsMessage(ws, {
                    type: 'error',
                    code: 'SESSION_EXPIRING',
                    message: 'Live session reached its duration limit and will reconnect.',
                  });
                }
              },
              onerror: (errEvent) => {
                if (isClosed || errorSent) return;
                errorSent = true;
                const mapped = mapLiveErrorPayload(
                  (errEvent as { error?: unknown; message?: string })?.error ??
                    (errEvent as { message?: string })?.message ??
                    errEvent
                );
                console.error('[VisionMate /ws/live Gemini error]', mapped.message);
                sendWsMessage(ws, {
                  type: 'error',
                  code: mapped.code,
                  message: mapped.message,
                });
              },
              onclose: (closeEvent) => {
                if (isClosed) return;
                const code = (closeEvent as { code?: number })?.code ?? 1000;
                const reason = (closeEvent as { reason?: string })?.reason ?? '';
                if (code !== 1000 && !errorSent) {
                  errorSent = true;
                  const mapped = mapLiveErrorPayload(
                    reason || `Live session closed (code ${code}).`
                  );
                  sendWsMessage(ws, {
                    type: 'error',
                    code: mapped.code,
                    message: mapped.message,
                  });
                }
                cleanup();
              },
            },
          });

          if (isClosed) {
            try {
              session.close();
            } catch {
              // Ignore
            }
            return;
          }

          geminiSession = session;
          isConnecting = false;
          maybeEmitReady();
        } catch (err) {
          isConnecting = false;
          if (!isClosed && !errorSent) {
            errorSent = true;
            const mapped = mapLiveErrorPayload(err);
            console.error('[VisionMate /ws/live connect failed]', err);
            sendWsMessage(ws, {
              type: 'error',
              code: mapped.code,
              message: mapped.message,
            });
          }
          cleanup();
        }
        return;
      }

      if (!geminiSession || isClosed) {
        return;
      }

      if (msg.type === 'audio') {
        try {
          geminiSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: msg.mimeType,
            },
          });
        } catch (err) {
          console.warn('[VisionMate /ws/live audio forward error]', err);
        }
        return;
      }

      if (msg.type === 'audio_end') {
        try {
          geminiSession.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
          // Ignore
        }
        return;
      }

      if (msg.type === 'video') {
        const now = Date.now();
        if (now - lastVideoSentAt < MIN_LIVE_VIDEO_INTERVAL_MS) {
          return;
        }
        lastVideoSentAt = now;
        pushVideoFrameToSession(msg.data, msg.mimeType);
        return;
      }

      if (msg.type === 'text') {
        try {
          if (pendingVideoFrame && !isModelTurnActive) {
            flushPendingVideoFrame();
          }
          geminiSession.sendRealtimeInput({ text: msg.text });
        } catch (err) {
          console.warn('[VisionMate /ws/live text forward error]', err);
        }
        return;
      }

      if (msg.type === 'update_config') {
        activeAlertsOnly = msg.alertsOnly;
        try {
          geminiSession.sendContextUpdate({
            systemInstruction: buildLiveCompanionSystemInstruction(activeAlertsOnly),
          });
        } catch {
          // Context updates may be ignored if session is closing
        }
      }
    });
  });

  const server = httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `VisionMate AI server running on http://0.0.0.0:${PORT} (${
        useProductionStatic ? 'production static' : 'vite dev'
      })`
    );
  });

  process.on('SIGTERM', () => {
    wss.clients.forEach((client) => {
      try {
        client.close();
      } catch {
        // Ignore
      }
    });
    server.close(() => {
      process.exit(0);
    });
  });
}

startServer().catch((err) => {
  console.error('Failed to start VisionMate AI server:', err);
  process.exit(1);
});
