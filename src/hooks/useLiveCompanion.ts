import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CapturedFrame,
  CompanionVoiceName,
  LiveConnectionState,
  LiveTranscriptItem,
} from '../types/vision';
import {
  LIVE_OUTPUT_SAMPLE_RATE,
  TARGET_MIC_SAMPLE_RATE,
  computeAudioRms,
  decodeBase64Pcm16ToFloat32,
  encodeFloat32Pcm16Base64,
} from '../utils/pcmAudio';
import type { ServerLiveMessage } from '../utils/liveProtocol';

export interface UseLiveCompanionOptions {
  voiceName: CompanionVoiceName;
  alertsOnly: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  capturedFrame: CapturedFrame | null;
  sampleLiveFrame: () => CapturedFrame | null;
  onAnnounce?: (message: string, priority?: 'polite' | 'assertive') => void;
}

export interface StartCompanionOptions {
  allowWithoutMic?: boolean;
  alertsOnlyOverride?: boolean;
}

function mapMicError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : (err as Error)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Microphone permission was denied. You can still type questions below, enable mic access in site settings, or switch to Low-Data Snapshot Mode.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone was detected on this device. You can type questions below or switch to Low-Data Snapshot Mode.';
  }
  return 'Microphone capture is unavailable right now. You can type questions below or switch to Low-Data Snapshot Mode.';
}

function appendTranscriptChunk(
  list: LiveTranscriptItem[],
  role: 'user' | 'assistant',
  chunk: string,
  isFinal: boolean
): LiveTranscriptItem[] {
  if (!chunk) return list;
  const last = list[list.length - 1];
  if (last && last.role === role && !last.isFinal) {
    const updated: LiveTranscriptItem = {
      ...last,
      text: `${last.text}${chunk}`,
      isFinal,
      timestamp: new Date().toISOString(),
    };
    return [...list.slice(0, -1), updated];
  }
  const entry: LiveTranscriptItem = {
    id: `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    role,
    text: chunk.trimStart(),
    timestamp: new Date().toISOString(),
    isFinal,
  };
  return [...list.slice(-39), entry];
}

export function useLiveCompanion({
  voiceName,
  alertsOnly,
  videoRef,
  capturedFrame,
  sampleLiveFrame,
  onAnnounce,
}: UseLiveCompanionOptions) {
  const [connectionState, setConnectionState] =
    useState<LiveConnectionState>('disconnected');
  const [isMicActive, setIsMicActive] = useState(false);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [isModelSpeaking, setIsModelSpeaking] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [transcripts, setTranscripts] = useState<LiveTranscriptItem[]>([]);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [videoFramesSent, setVideoFramesSent] = useState(0);

  // Refs for clean async audio/video callbacks without stale React closures
  const wsRef = useRef<WebSocket | null>(null);
  const connectionStateRef = useRef<LiveConnectionState>('disconnected');
  const isMicMutedRef = useRef(false);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const queuedSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef(0);
  const videoIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastLevelUiUpdateRef = useRef(0);
  const lastStaticFrameSentAtRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  const voiceNameRef = useRef(voiceName);
  const alertsOnlyRef = useRef(alertsOnly);
  const capturedFrameRef = useRef(capturedFrame);
  const sampleLiveFrameRef = useRef(sampleLiveFrame);
  const onAnnounceRef = useRef(onAnnounce);

  useEffect(() => {
    voiceNameRef.current = voiceName;
    alertsOnlyRef.current = alertsOnly;
    capturedFrameRef.current = capturedFrame;
    sampleLiveFrameRef.current = sampleLiveFrame;
    onAnnounceRef.current = onAnnounce;
  }, [voiceName, alertsOnly, capturedFrame, sampleLiveFrame, onAnnounce]);

  const setConnState = useCallback((next: LiveConnectionState) => {
    connectionStateRef.current = next;
    setConnectionState(next);
  }, []);

  const stopPlaybackQueue = useCallback(() => {
    queuedSourcesRef.current.forEach((source) => {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    });
    queuedSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    setIsModelSpeaking(false);
    setAudioLevel(0);
  }, []);

  const teardownMediaAndSocket = useCallback(() => {
    if (videoIntervalRef.current) {
      clearInterval(videoIntervalRef.current);
      videoIntervalRef.current = null;
    }

    if (micProcessorRef.current) {
      try {
        micProcessorRef.current.onaudioprocess = null;
        micProcessorRef.current.disconnect();
      } catch {
        // Ignore
      }
      micProcessorRef.current = null;
    }

    if (micSourceRef.current) {
      try {
        micSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      micSourceRef.current = null;
    }

    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore
        }
      });
      micStreamRef.current = null;
    }

    if (micAudioCtxRef.current) {
      micAudioCtxRef.current.close().catch(() => {});
      micAudioCtxRef.current = null;
    }

    stopPlaybackQueue();

    if (playbackCtxRef.current) {
      playbackCtxRef.current.close().catch(() => {});
      playbackCtxRef.current = null;
    }

    if (wsRef.current) {
      const sock = wsRef.current;
      wsRef.current = null;
      if (sock.readyState === WebSocket.OPEN) {
        try {
          sock.send(JSON.stringify({ type: 'stop' }));
        } catch {
          // Ignore
        }
      }
      try {
        sock.close();
      } catch {
        // Ignore
      }
    }

    setIsMicActive(false);
    setAudioLevel(0);
  }, [stopPlaybackQueue]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      teardownMediaAndSocket();
    };
  }, [teardownMediaAndSocket]);

  const stopCompanion = useCallback(
    (announceStop = true) => {
      teardownMediaAndSocket();
      setConnState('disconnected');
      isMicMutedRef.current = false;
      setIsMicMuted(false);
      if (announceStop) {
        onAnnounceRef.current?.('Live Companion stopped.', 'polite');
      }
    },
    [setConnState, teardownMediaAndSocket]
  );

  const schedulePcmAudioChunk = useCallback((base64Pcm: string) => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    if (!playbackCtxRef.current || playbackCtxRef.current.state === 'closed') {
      playbackCtxRef.current = new AudioCtx({ sampleRate: LIVE_OUTPUT_SAMPLE_RATE });
    }
    const ctx = playbackCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const floatSamples = decodeBase64Pcm16ToFloat32(base64Pcm);
    if (floatSamples.length === 0) return;

    // Drive audio bar with real output RMS when model speaks
    const rms = computeAudioRms(floatSamples);
    setAudioLevel(rms);
    setIsModelSpeaking(true);

    const buffer = ctx.createBuffer(1, floatSamples.length, LIVE_OUTPUT_SAMPLE_RATE);
    buffer.getChannelData(0).set(floatSamples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.015, nextStartTimeRef.current);
    nextStartTimeRef.current = startAt + buffer.duration;

    queuedSourcesRef.current.add(source);
    source.onended = () => {
      queuedSourcesRef.current.delete(source);
      if (queuedSourcesRef.current.size === 0 && mountedRef.current) {
        setIsModelSpeaking(false);
        setAudioLevel(0);
      }
    };

    source.start(startAt);
  }, []);

  const setupMicPipeline = useCallback(async (stream: MediaStream) => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Web Audio API is unavailable for microphone capture.');
    }

    const ctx = new AudioCtx({ sampleRate: TARGET_MIC_SAMPLE_RATE });
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    micAudioCtxRef.current = ctx;

    const source = ctx.createMediaStreamSource(stream);
    micSourceRef.current = source;

    const processor = ctx.createScriptProcessor(2048, 1, 1);
    micProcessorRef.current = processor;

    // Keep graph alive without echoing mic back to device speakers
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;

    processor.onaudioprocess = (event: AudioProcessingEvent) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN || connectionStateRef.current !== 'connected') {
        return;
      }

      const input = event.inputBuffer.getChannelData(0);
      if (isMicMutedRef.current) {
        const now = performance.now();
        if (now - lastLevelUiUpdateRef.current > 120) {
          lastLevelUiUpdateRef.current = now;
          if (queuedSourcesRef.current.size === 0) {
            setAudioLevel(0);
          }
        }
        return;
      }

      const now = performance.now();
      if (now - lastLevelUiUpdateRef.current > 65 && queuedSourcesRef.current.size === 0) {
        lastLevelUiUpdateRef.current = now;
        setAudioLevel(computeAudioRms(input));
      }

      const base64 = encodeFloat32Pcm16Base64(input, ctx.sampleRate);
      if (base64.length > 0) {
        ws.send(
          JSON.stringify({
            type: 'audio',
            data: base64,
            mimeType: 'audio/pcm;rate=16000',
          })
        );
      }
    };

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(ctx.destination);
    setIsMicActive(true);
  }, []);

  const startVideoSampler = useCallback(() => {
    if (videoIntervalRef.current) {
      clearInterval(videoIntervalRef.current);
    }

    const sendFrameIfReady = () => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN || connectionStateRef.current !== 'connected') {
        return;
      }

      const video = videoRef.current;
      if (video && video.readyState >= 2 && video.videoWidth > 0) {
        const frame = sampleLiveFrameRef.current();
        if (frame) {
          ws.send(
            JSON.stringify({
              type: 'video',
              data: frame.base64,
              mimeType: frame.mimeType,
            })
          );
          setVideoFramesSent((prev) => prev + 1);
        }
        return;
      }

      // If no live camera video, forward active Test Scene / uploaded frame once whenever it changes
      const staticFrame = capturedFrameRef.current;
      if (staticFrame && staticFrame.capturedAt !== lastStaticFrameSentAtRef.current) {
        lastStaticFrameSentAtRef.current = staticFrame.capturedAt;
        ws.send(
          JSON.stringify({
            type: 'video',
            data: staticFrame.base64,
            mimeType: staticFrame.mimeType,
          })
        );
        setVideoFramesSent((prev) => prev + 1);
      }
    };

    // Send initial frame immediately after connection ready, then cap strictly at 1 FPS (1000ms)
    sendFrameIfReady();
    videoIntervalRef.current = setInterval(sendFrameIfReady, 1000);
  }, [videoRef]);

  const startCompanion = useCallback(
    async (options: StartCompanionOptions = {}): Promise<boolean> => {
      teardownMediaAndSocket();
      setSessionError(null);
      setMicError(null);
      setTranscripts([]);
      setVideoFramesSent(0);
      lastStaticFrameSentAtRef.current = null;
      isMicMutedRef.current = false;
      setIsMicMuted(false);
      setConnState('connecting');

      // Pre-warm playback AudioContext inside user gesture call stack
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        try {
          const pCtx = new AudioCtx({ sampleRate: LIVE_OUTPUT_SAMPLE_RATE });
          if (pCtx.state === 'suspended') {
            pCtx.resume().catch(() => {});
          }
          playbackCtxRef.current = pCtx;
        } catch {
          // Will retry on first audio packet
        }
      }

      // Attempt microphone capture (gracefully degrades to listen + typed Q&A if denied/missing)
      let micStream: MediaStream | null = null;
      if (
        typeof navigator !== 'undefined' &&
        navigator.mediaDevices &&
        typeof navigator.mediaDevices.getUserMedia === 'function'
      ) {
        try {
          micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              channelCount: 1,
              sampleRate: TARGET_MIC_SAMPLE_RATE,
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: false,
          });
          micStreamRef.current = micStream;
        } catch (err) {
          const friendlyMicError = mapMicError(err);
          setMicError(friendlyMicError);
          onAnnounceRef.current?.(friendlyMicError, 'polite');
          if (options.allowWithoutMic === false) {
            setConnState('error');
            setSessionError(friendlyMicError);
            return false;
          }
        }
      } else {
        setMicError(
          'Microphone capture is not supported in this browser. Type questions below or switch to Snapshot Mode.'
        );
      }

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${wsProtocol}//${window.location.host}/ws/live`;

      return await new Promise<boolean>((resolve) => {
        let settled = false;
        const sock = new WebSocket(wsUrl);
        wsRef.current = sock;

        sock.onopen = () => {
          if (!mountedRef.current || wsRef.current !== sock) return;
          sock.send(
            JSON.stringify({
              type: 'init',
              voiceName: voiceNameRef.current,
              alertsOnly: options.alertsOnlyOverride ?? alertsOnlyRef.current,
              greeting: true,
            })
          );
        };

        sock.onmessage = async (event) => {
          if (!mountedRef.current || wsRef.current !== sock) return;

          let msg: ServerLiveMessage;
          try {
            msg = JSON.parse(String(event.data)) as ServerLiveMessage;
          } catch {
            return;
          }

          if (msg.type === 'ready') {
            setConnState('connected');
            if (micStream) {
              try {
                await setupMicPipeline(micStream);
              } catch {
                setMicError(
                  'Could not start microphone audio processor. You can still type questions below.'
                );
              }
            }
            startVideoSampler();
            onAnnounceRef.current?.(
              'Live Companion connected. Speak any question anytime.',
              'polite'
            );
            if (!settled) {
              settled = true;
              resolve(true);
            }
            return;
          }

          if (msg.type === 'audio') {
            schedulePcmAudioChunk(msg.data);
            return;
          }

          if (msg.type === 'interrupted') {
            stopPlaybackQueue();
            setTranscripts((prev) => {
              const last = prev[prev.length - 1];
              if (last && last.role === 'assistant' && !last.isFinal) {
                return [
                  ...prev.slice(0, -1),
                  { ...last, isFinal: true },
                ];
              }
              return prev;
            });
            return;
          }

          if (msg.type === 'input_transcript') {
            setTranscripts((prev) =>
              appendTranscriptChunk(prev, 'user', msg.text, Boolean(msg.isFinal))
            );
            return;
          }

          if (msg.type === 'output_transcript') {
            setTranscripts((prev) =>
              appendTranscriptChunk(prev, 'assistant', msg.text, Boolean(msg.isFinal))
            );
            return;
          }

          if (msg.type === 'turn_complete') {
            setTranscripts((prev) =>
              prev.map((item, idx) =>
                idx === prev.length - 1 ? { ...item, isFinal: true } : item
              )
            );
            return;
          }

          if (msg.type === 'error') {
            setSessionError(msg.message);
            onAnnounceRef.current?.(msg.message, 'assertive');
            if (msg.code === 'SESSION_EXPIRING') {
              setConnState('reconnecting');
            } else {
              setConnState('error');
              teardownMediaAndSocket();
              if (!settled) {
                settled = true;
                resolve(false);
              }
            }
          }
        };

        sock.onerror = () => {
          if (!mountedRef.current || wsRef.current !== sock) return;
          const errMsg =
            'Unable to connect to the Live Companion WebSocket server. Check your connection or use Low-Data Snapshot Mode.';
          setSessionError(errMsg);
          setConnState('error');
          teardownMediaAndSocket();
          if (!settled) {
            settled = true;
            resolve(false);
          }
        };

        sock.onclose = () => {
          if (!mountedRef.current || wsRef.current !== sock) return;
          if (connectionStateRef.current !== 'error') {
            setConnState('disconnected');
          }
          teardownMediaAndSocket();
          if (!settled) {
            settled = true;
            resolve(false);
          }
        };
      });
    },
    [
      schedulePcmAudioChunk,
      setConnState,
      setupMicPipeline,
      startVideoSampler,
      stopPlaybackQueue,
      teardownMediaAndSocket,
    ]
  );

  const toggleMicMute = useCallback(() => {
    const next = !isMicMutedRef.current;
    isMicMutedRef.current = next;
    setIsMicMuted(next);
    const ws = wsRef.current;
    if (next && ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'audio_end' }));
    }
    onAnnounceRef.current?.(
      next ? 'Live Companion microphone muted.' : 'Live Companion microphone active.',
      'polite'
    );
  }, []);

  const sendTextMessage = useCallback(
    (text: string, source: 'user' | 'radar' = 'user'): boolean => {
      const cleaned = text.trim();
      if (!cleaned) return false;
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN || connectionStateRef.current !== 'connected') {
        return false;
      }

      ws.send(JSON.stringify({ type: 'text', text: cleaned, source }));
      setTranscripts((prev) => [
        ...prev.slice(-39),
        {
          id: `${source}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: source === 'radar' ? 'radar' : 'user',
          text:
            source === 'radar'
              ? cleaned.replace(/^\[LOCAL RADAR HAZARD\]\s*/i, '')
              : cleaned,
          timestamp: new Date().toISOString(),
          isFinal: true,
        },
      ]);
      return true;
    },
    []
  );

  const recordRadarTranscript = useCallback((warningText: string) => {
    setTranscripts((prev) => [
      ...prev.slice(-39),
      {
        id: `radar-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'radar',
        text: warningText,
        timestamp: new Date().toISOString(),
        isFinal: true,
      },
    ]);
  }, []);

  const updateLiveAlertsOnly = useCallback((nextAlertsOnly: boolean) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && connectionStateRef.current === 'connected') {
      ws.send(JSON.stringify({ type: 'update_config', alertsOnly: nextAlertsOnly }));
    }
  }, []);

  const retryMicrophone = useCallback(async () => {
    if (connectionStateRef.current !== 'connected') return;
    setMicError(null);
    if (micProcessorRef.current) {
      try {
        micProcessorRef.current.onaudioprocess = null;
        micProcessorRef.current.disconnect();
      } catch {
        // Ignore
      }
      micProcessorRef.current = null;
    }
    if (micSourceRef.current) {
      try {
        micSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      micSourceRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore
        }
      });
      micStreamRef.current = null;
    }
    if (micAudioCtxRef.current) {
      micAudioCtxRef.current.close().catch(() => {});
      micAudioCtxRef.current = null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: TARGET_MIC_SAMPLE_RATE,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      micStreamRef.current = stream;
      await setupMicPipeline(stream);
      onAnnounceRef.current?.('Microphone enabled for Live Companion.', 'polite');
    } catch (err) {
      setMicError(mapMicError(err));
    }
  }, [setupMicPipeline]);

  return {
    connectionState,
    isCompanionActive:
      connectionState === 'connecting' ||
      connectionState === 'connected' ||
      connectionState === 'reconnecting',
    isCompanionConnected: connectionState === 'connected',
    isMicActive,
    isMicMuted,
    micError,
    isModelSpeaking,
    audioLevel,
    transcripts,
    sessionError,
    videoFramesSent,
    startCompanion,
    stopCompanion,
    stopPlayback: stopPlaybackQueue,
    toggleMicMute,
    sendTextMessage,
    recordRadarTranscript,
    updateLiveAlertsOnly,
    retryMicrophone,
  };
}
