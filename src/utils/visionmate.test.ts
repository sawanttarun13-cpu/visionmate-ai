import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSystemInstruction,
  buildUserPrompt,
  validateAnalyzePayload,
} from './promptBuilder';
import {
  NO_HAZARD_STANDARD_NOTE,
  parseGeminiAnalysisResponse,
  sanitizeSafetyLanguage,
} from './aiResponseParser';
import {
  buildSafeTelHref,
  clampSpeechRate,
  createHistoryEntry,
  sanitizePhoneNumber,
  validateEmergencyContact,
} from './validators';
import { parseVoiceCommand } from './voiceCommands';
import { decideLiveWalkSpeech } from './liveWalkScheduler';
import {
  GEMINI_GENERAL_MODEL,
  GEMINI_HIGH_THROUGHPUT_MODEL,
  classifyGeminiError,
  formatRetryWait,
  parseRetryDelaySeconds,
  selectCandidateModels,
} from './geminiRateLimit';
import {
  computeFrameChangeScore,
  shouldSkipUnchangedLiveFrame,
} from './frameDiff';
import { normalizeVoiceOptions } from '../services/speechService';
import {
  computeAudioRms,
  decodeBase64Pcm16ToFloat32,
  downsampleFloat32To16kHz,
  encodeFloat32Pcm16Base64,
  float32ToPcm16Bytes,
  pcm16BytesToFloat32,
} from './pcmAudio';
import {
  buildLiveCompanionSystemInstruction,
  validateClientLiveMessage,
} from './liveProtocol';
import {
  classifyHorizontalZone,
  computeObjectCoverTransform,
  coordinateTier1Alert,
  formatObstacleWarning,
  scoreDetectionsWithHistory,
  selectAlertableObstacle,
  selectHapticPattern,
} from './obstacleRadar';

const VALID_SAMPLE_B64 = 'A'.repeat(64);

test('validateAnalyzePayload accepts valid scene_description with detailLevel', () => {
  const result = validateAnalyzePayload({
    imageBase64: VALID_SAMPLE_B64,
    mimeType: 'image/jpeg',
    mode: 'scene_description',
    detailLevel: 'key_objects_only',
  });
  assert.equal(result.valid, true);
  assert.equal(result.sanitized?.detailLevel, 'key_objects_only');
});

test('validateAnalyzePayload accepts live_walk with previousSummary and alertsOnly', () => {
  const result = validateAnalyzePayload({
    imageBase64: VALID_SAMPLE_B64,
    mimeType: 'image/jpeg',
    mode: 'live_walk',
    previousSummary: 'Indoor hallway with doorway ahead.',
    alertsOnly: true,
  });
  assert.equal(result.valid, true);
  assert.equal(result.sanitized?.mode, 'live_walk');
  assert.equal(result.sanitized?.alertsOnly, true);
  assert.equal(result.sanitized?.previousSummary, 'Indoor hallway with doorway ahead.');

  const liveSys = buildSystemInstruction('live_walk', 'brief_summary', true);
  assert.match(liveSys, /ALERT-PRIORITIZED/);
  assert.match(liveSys, /ALERTS ONLY/);
});

test('validateAnalyzePayload rejects invalid mode and invalid detailLevel', () => {
  const badMode = validateAnalyzePayload({
    imageBase64: VALID_SAMPLE_B64,
    mimeType: 'image/jpeg',
    mode: 'unknown_mode',
  });
  assert.equal(badMode.valid, false);

  const badDetail = validateAnalyzePayload({
    imageBase64: VALID_SAMPLE_B64,
    mimeType: 'image/jpeg',
    mode: 'scene_description',
    detailLevel: 'ultra_verbose',
  });
  assert.equal(badDetail.valid, false);
});

test('validateAnalyzePayload requires targetObject or question for find_object', () => {
  const missing = validateAnalyzePayload({
    imageBase64: VALID_SAMPLE_B64,
    mimeType: 'image/jpeg',
    mode: 'find_object',
  });
  assert.equal(missing.valid, false);

  const ok = validateAnalyzePayload({
    imageBase64: VALID_SAMPLE_B64,
    mimeType: 'image/jpeg',
    mode: 'find_object',
    targetObject: 'blue water bottle',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.sanitized?.targetObject, 'blue water bottle');
});

test('buildSystemInstruction and buildUserPrompt adapt to all three scene detail levels', () => {
  const briefSys = buildSystemInstruction('scene_description', 'brief_summary');
  const detailedSys = buildSystemInstruction('scene_description', 'detailed_description');
  const objectsSys = buildSystemInstruction('scene_description', 'key_objects_only');

  assert.match(briefSys, /BRIEF SUMMARY/);
  assert.match(detailedSys, /DETAILED DESCRIPTION/);
  assert.match(objectsSys, /KEY OBJECTS ONLY/);

  const briefPrompt = buildUserPrompt({
    imageBase64: VALID_SAMPLE_B64,
    mimeType: 'image/jpeg',
    mode: 'scene_description',
    detailLevel: 'brief_summary',
  });
  const objectsPrompt = buildUserPrompt({
    imageBase64: VALID_SAMPLE_B64,
    mimeType: 'image/jpeg',
    mode: 'scene_description',
    detailLevel: 'key_objects_only',
  });
  assert.match(briefPrompt, /Brief Summary/);
  assert.match(objectsPrompt, /Key Objects Only/);
});

test('parseGeminiAnalysisResponse parses structured JSON and preserves detailLevel', () => {
  const json = JSON.stringify({
    mode: 'scene_description',
    summary: 'A living room with a sofa ahead and a table on the left.',
    observations: ['Charcoal sofa in center', 'Wooden table on left'],
    potential_hazards: [],
    confidence_note: 'Clear daylight view.',
    speak_response: 'You appear to be in a living room with a sofa ahead.',
  });

  const parsed = parseGeminiAnalysisResponse(json, {
    mode: 'scene_description',
    detailLevel: 'detailed_description',
  });

  assert.equal(parsed.mode, 'scene_description');
  assert.equal(parsed.detailLevel, 'detailed_description');
  assert.equal(parsed.observations.length, 2);
  assert.equal(parsed.speak_response, 'You appear to be in a living room with a sofa ahead.');
});

test('parseGeminiAnalysisResponse handles plain text gracefully without exposing JSON error', () => {
  const parsed = parseGeminiAnalysisResponse('There is a sign reading Open Daily.', {
    mode: 'read_text',
  });
  assert.equal(parsed.mode, 'read_text');
  assert.equal(parsed.extracted_text, 'There is a sign reading Open Daily.');
  assert.equal(parsed.speak_response, 'There is a sign reading Open Daily.');
});

test('sanitizeSafetyLanguage removes overconfident safety claims and enforces mobility aid note', () => {
  const unsafeText = 'The path is completely safe and safe to walk forward.';
  const sanitized = sanitizeSafetyLanguage(unsafeText);
  assert.doesNotMatch(sanitized, /completely safe/i);
  assert.doesNotMatch(sanitized, /safe to walk/i);

  const safetyParsed = parseGeminiAnalysisResponse(
    JSON.stringify({
      mode: 'safety_scan',
      summary: 'No obstacles detected.',
      observations: ['Hallway appears open'],
      potential_hazards: [],
      priority: 'LOW',
      confidence_note: 'Limited camera angle.',
      speak_response: 'Nothing obvious ahead.',
    }),
    { mode: 'safety_scan' }
  );
  assert.equal(safetyParsed.priority, 'LOW');
  assert.match(safetyParsed.speak_response, /mobility aid/i);

  const emptySafety = parseGeminiAnalysisResponse('', { mode: 'safety_scan' });
  assert.equal(emptySafety.summary, NO_HAZARD_STANDARD_NOTE);
});

test('decideLiveWalkSpeech prioritizes HIGH alerts and suppresses routine chatter', () => {
  const baseState = {
    lastSpokenAt: 0,
    lastSpokenText: '',
    lastAmbientSpokenAt: 0,
  };

  const highAlert = parseGeminiAnalysisResponse(
    JSON.stringify({
      mode: 'live_walk',
      priority: 'HIGH',
      scene_changed: true,
      should_interrupt: true,
      summary: 'Steps directly ahead.',
      observations: ['Three concrete steps ahead'],
      potential_hazards: ['Steps directly ahead'],
      confidence_note: 'Clear view.',
      speak_response: 'ALERT. Three steps directly ahead. Pause and verify.',
    }),
    { mode: 'live_walk' }
  );

  const highDecision = decideLiveWalkSpeech({
    result: highAlert,
    alertsOnly: true,
    isCurrentlySpeaking: true,
    nowMs: 10_000,
    state: baseState,
  });
  assert.equal(highDecision.shouldSpeak, true);
  assert.equal(highDecision.interrupt, true);
  assert.equal(highDecision.playAlertTone, true);

  const lowRoutine = parseGeminiAnalysisResponse(
    JSON.stringify({
      mode: 'live_walk',
      priority: 'LOW',
      scene_changed: false,
      should_interrupt: false,
      summary: 'Open hallway.',
      observations: ['Hallway walls'],
      potential_hazards: [],
      confidence_note: 'Clear.',
      speak_response: 'Indoor hallway ahead.',
    }),
    { mode: 'live_walk' }
  );

  // Alerts-only suppresses LOW priority completely
  const suppressedAlertsOnly = decideLiveWalkSpeech({
    result: lowRoutine,
    alertsOnly: true,
    isCurrentlySpeaking: false,
    nowMs: 20_000,
    state: baseState,
  });
  assert.equal(suppressedAlertsOnly.shouldSpeak, false);

  // Unchanged routine scene is suppressed even when alertsOnly is false
  const suppressedUnchanged = decideLiveWalkSpeech({
    result: lowRoutine,
    alertsOnly: false,
    isCurrentlySpeaking: false,
    nowMs: 30_000,
    state: {
      ...baseState,
      lastAmbientSpokenAt: 10_000,
    },
  });
  assert.equal(suppressedUnchanged.shouldSpeak, false);

  // New routine scene speaks calmly without interrupting
  const changedScene = { ...lowRoutine, scene_changed: true };
  const ambientDecision = decideLiveWalkSpeech({
    result: changedScene,
    alertsOnly: false,
    isCurrentlySpeaking: false,
    nowMs: 30_000,
    state: {
      ...baseState,
      lastAmbientSpokenAt: 10_000,
    },
  });
  assert.equal(ambientDecision.shouldSpeak, true);
  assert.equal(ambientDecision.interrupt, false);
  assert.equal(ambientDecision.playAlertTone, false);
});

test('parseVoiceCommand recognizes live walking, detail level changes, modes, object search, and playback', () => {
  assert.deepEqual(parseVoiceCommand('start live walking'), {
    type: 'live_walk_control',
    action: 'start',
    rawTranscript: 'start live walking',
  });

  assert.deepEqual(parseVoiceCommand('stop live walking'), {
    type: 'live_walk_control',
    action: 'stop',
    rawTranscript: 'stop live walking',
  });

  assert.deepEqual(parseVoiceCommand('alerts only'), {
    type: 'live_walk_control',
    action: 'alerts_only_on',
    rawTranscript: 'alerts only',
  });

  assert.deepEqual(parseVoiceCommand('switch to detailed description'), {
    type: 'set_detail_level',
    detailLevel: 'detailed_description',
    alsoDescribe: false,
    rawTranscript: 'switch to detailed description',
  });

  assert.deepEqual(parseVoiceCommand('describe surroundings key objects only'), {
    type: 'set_detail_level',
    detailLevel: 'key_objects_only',
    alsoDescribe: true,
    rawTranscript: 'describe surroundings key objects only',
  });

  assert.deepEqual(parseVoiceCommand('brief summary'), {
    type: 'set_detail_level',
    detailLevel: 'brief_summary',
    alsoDescribe: false,
    rawTranscript: 'brief summary',
  });

  const findIntent = parseVoiceCommand('find my blue water bottle');
  assert.equal(findIntent.type === 'run_mode' && findIntent.mode, 'find_object');
  assert.equal(findIntent.type === 'run_mode' && findIntent.targetObject, 'blue water bottle');

  assert.deepEqual(parseVoiceCommand('stop speaking'), {
    type: 'playback',
    action: 'stop',
    rawTranscript: 'stop speaking',
  });

  assert.deepEqual(parseVoiceCommand('What is on the table?'), {
    type: 'ask_question',
    question: 'What is on the table?',
    rawTranscript: 'What is on the table?',
  });
});

test('validators sanitize tel: links and enforce opt-in image storage privacy', () => {
  assert.equal(sanitizePhoneNumber('+1 (555) 123-4567'), '+15551234567');
  assert.equal(buildSafeTelHref('javascript:alert(1)'), null);
  assert.equal(buildSafeTelHref('+1 555-0199'), 'tel:+15550199');
  assert.equal(clampSpeechRate(5), 1.8);
  assert.equal(clampSpeechRate(0.1), 0.6);

  assert.equal(validateEmergencyContact({ name: '', phone: '911' }).valid, false);
  assert.equal(validateEmergencyContact({ name: 'Caregiver', phone: '555-0123' }).valid, true);

  const mockResult = parseGeminiAnalysisResponse(
    JSON.stringify({
      mode: 'scene_description',
      summary: 'A room.',
      observations: [],
      potential_hazards: [],
      confidence_note: 'Note',
      speak_response: 'A room.',
    }),
    { mode: 'scene_description', detailLevel: 'brief_summary' }
  );

  const privateEntry = createHistoryEntry({
    result: mockResult,
    userQuestion: 'Describe surroundings',
    imageDataUrl: 'data:image/jpeg;base64,abc',
    saveImagesLocally: false,
  });
  assert.equal(privateEntry.imageDataUrl, undefined);

  const optInEntry = createHistoryEntry({
    result: mockResult,
    userQuestion: 'Describe surroundings',
    imageDataUrl: 'data:image/jpeg;base64,abc',
    saveImagesLocally: true,
  });
  assert.equal(optInEntry.imageDataUrl, 'data:image/jpeg;base64,abc');
});

test('geminiRateLimit classifies daily quota 429s and routes around exhausted models', () => {
  const daily429 = new Error(
    '{"error":{"code":429,"message":"Quota exceeded for metric: generate_content_free_tier_requests, limit: 20, model: gemini-4-hydrogen. Please retry in 4h46m29.14s.","status":"RESOURCE_EXHAUSTED","details":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"},{"retryDelay":"17189s"}]}}'
  );

  assert.equal(parseRetryDelaySeconds(daily429.message), 17189);
  assert.equal(parseRetryDelaySeconds('Please retry in 18.2s.'), 19);

  const classified = classifyGeminiError(daily429);
  assert.equal(classified.isRateLimit, true);
  assert.equal(classified.isDailyQuota, true);
  assert.equal(classified.retryAfterSeconds, 17189);

  // Live walking prefers high-throughput flash-lite first
  const emptyCooldowns = new Map<string, number>();
  assert.deepEqual(selectCandidateModels('live_walk', emptyCooldowns, 1000), [
    GEMINI_HIGH_THROUGHPUT_MODEL,
    GEMINI_GENERAL_MODEL,
  ]);

  // General modes fail over straight to flash-lite when gemini-4-hydrogen is in cooldown
  const hydrogenExhausted = new Map<string, number>([[GEMINI_GENERAL_MODEL, 60_000]]);
  assert.deepEqual(selectCandidateModels('scene_description', hydrogenExhausted, 10_000), [
    GEMINI_HIGH_THROUGHPUT_MODEL,
  ]);

  assert.equal(formatRetryWait(25), '25 seconds');
  assert.equal(formatRetryWait(150), '3 minutes');
});

test('frameDiff skips visually static frames within heartbeat window and triggers on movement', () => {
  const frameA = new Uint8Array(64).fill(120);
  const frameAlmostSame = new Uint8Array(64).fill(122);
  const frameMoved = new Uint8Array(64).fill(200);

  assert.ok(computeFrameChangeScore(frameA, frameAlmostSame) < 0.02);
  assert.ok(computeFrameChangeScore(frameA, frameMoved) > 0.25);

  assert.equal(
    shouldSkipUnchangedLiveFrame({
      prevSignature: frameA,
      nextSignature: frameAlmostSame,
      msSinceLastAnalysis: 4000,
    }),
    true
  );

  assert.equal(
    shouldSkipUnchangedLiveFrame({
      prevSignature: frameA,
      nextSignature: frameMoved,
      msSinceLastAnalysis: 4000,
    }),
    false
  );

  // Force heartbeat scan after 20 seconds even when static
  assert.equal(
    shouldSkipUnchangedLiveFrame({
      prevSignature: frameA,
      nextSignature: frameAlmostSame,
      msSinceLastAnalysis: 21_000,
    }),
    false
  );
});

test('normalizeVoiceOptions deduplicates identical entries and guarantees unique keys for colliding voiceURIs', () => {
  const normalized = normalizeVoiceOptions([
    { voiceURI: 'Hindi India', name: 'Hindi India', lang: 'hi-IN', default: false },
    { voiceURI: 'Hindi India', name: 'Hindi India', lang: 'hi-IN', default: false },
    { voiceURI: 'Chinese Hong Kong', name: 'Chinese Hong Kong', lang: 'zh-HK', default: false },
    { voiceURI: 'Chinese Hong Kong', name: 'Chinese Hong Kong', lang: 'yue-HK', default: false },
    { voiceURI: 'Google US English', name: 'Google US English', lang: 'en-US', default: true },
  ]);

  assert.equal(normalized.length, 4);
  const ids = normalized.map((v) => v.id);
  assert.equal(new Set(ids).size, normalized.length);
  assert.equal(normalized[3].id, 'Google US English');
});

test('pcmAudio encodes/decodes PCM16 LE roundtrip, downsamples 48kHz to 16kHz, and computes RMS', () => {
  const input = new Float32Array([0, 0.5, -0.5, 1.0, -1.0]);
  const bytes = float32ToPcm16Bytes(input);
  assert.equal(bytes.byteLength, input.length * 2);

  const decoded = pcm16BytesToFloat32(bytes);
  assert.equal(decoded.length, input.length);
  assert.ok(Math.abs(decoded[1] - 0.5) < 0.001);
  assert.ok(Math.abs(decoded[2] + 0.5) < 0.001);
  assert.ok(Math.abs(decoded[4] + 1.0) < 0.001);

  const b64 = encodeFloat32Pcm16Base64(new Float32Array(480).fill(0.25), 48_000);
  const resampledDecoded = decodeBase64Pcm16ToFloat32(b64);
  assert.equal(resampledDecoded.length, 160);
  assert.ok(Math.abs(resampledDecoded[0] - 0.25) < 0.001);

  assert.equal(downsampleFloat32To16kHz(new Float32Array(160), 16_000).length, 160);
  assert.equal(computeAudioRms(new Float32Array(100)), 0);
  assert.ok(computeAudioRms(new Float32Array(100).fill(0.2)) > 0.5);
});

test('liveProtocol validates WebSocket messages and builds alert-first system instruction', () => {
  const initOk = validateClientLiveMessage({
    type: 'init',
    voiceName: 'Zephyr',
    alertsOnly: true,
    greeting: true,
  });
  assert.equal(initOk.valid, true);
  assert.equal(initOk.message?.type, 'init');

  const initFallbackVoice = validateClientLiveMessage({
    type: 'init',
    voiceName: 'UnknownVoice',
  });
  assert.equal(initFallbackVoice.valid, true);
  if (initFallbackVoice.message?.type === 'init') {
    assert.equal(initFallbackVoice.message.voiceName, 'Zephyr');
  }

  const badVideo = validateClientLiveMessage({
    type: 'video',
    data: 'not-valid-base64!!!',
    mimeType: 'image/jpeg',
  });
  assert.equal(badVideo.valid, false);

  const validText = validateClientLiveMessage({
    type: 'text',
    text: '  What does that sign say?  ',
    source: 'user',
  });
  assert.equal(validText.valid, true);
  if (validText.message?.type === 'text') {
    assert.equal(validText.message.text, 'What does that sign say?');
  }

  const alertsInstr = buildLiveCompanionSystemInstruction(true);
  assert.match(alertsInstr, /ALERTS ONLY/);
  assert.match(alertsInstr, /Never claim/);
});

test('obstacleRadar scores zones, proximity, approach growth, haptics, cooldowns, and Tier-1/Tier-2 coordination', () => {
  assert.equal(classifyHorizontalZone(0.2), 'left');
  assert.equal(classifyHorizontalZone(0.5), 'center');
  assert.equal(classifyHorizontalZone(0.82), 'right');

  const firstPass = scoreDetectionsWithHistory({
    rawDetections: [{ bbox: [240, 180, 160, 180], class: 'person', score: 0.91 }],
    frameWidth: 640,
    frameHeight: 480,
    prevSnapshot: [],
    nowMs: 1_000,
  });
  assert.equal(firstPass.detections.length, 1);
  assert.equal(firstPass.detections[0].zone, 'center');
  assert.equal(firstPass.detections[0].approaching, false);

  // Person grows significantly in center -> approaching HIGH priority
  const secondPass = scoreDetectionsWithHistory({
    rawDetections: [{ bbox: [180, 110, 280, 310], class: 'person', score: 0.94 }],
    frameWidth: 640,
    frameHeight: 480,
    prevSnapshot: firstPass.nextSnapshot,
    nowMs: 1_600,
  });
  const hazard = secondPass.detections[0];
  assert.equal(hazard.approaching, true);
  assert.equal(hazard.priority, 'HIGH');
  assert.equal(formatObstacleWarning(hazard), 'Caution: person approaching center');
  assert.deepEqual(selectHapticPattern('HIGH'), [180, 80, 180]);
  assert.deepEqual(selectHapticPattern('MEDIUM'), [120]);
  assert.equal(selectHapticPattern('LOW'), null);

  // Cooldown suppresses duplicate alert within 4.5s
  const cooldownMap = new Map<string, number>();
  const picked1 = selectAlertableObstacle({
    detections: secondPass.detections,
    cooldownMap,
    nowMs: 2_000,
  });
  assert.ok(picked1 !== null);
  const picked2 = selectAlertableObstacle({
    detections: secondPass.detections,
    cooldownMap,
    nowMs: 3_500,
  });
  assert.equal(picked2, null);

  // Tier-1 / Tier-2 coordination avoids overlapping speech when companion is speaking
  const whenSpeaking = coordinateTier1Alert({
    detection: hazard,
    companionConnected: true,
    isModelSpeaking: true,
    voiceOutputEnabled: true,
    hapticFeedbackEnabled: true,
  });
  assert.equal(whenSpeaking.delivery, 'companion_cue');
  assert.deepEqual(whenSpeaking.vibratePattern, [180, 80, 180]);
  assert.match(whenSpeaking.cueText ?? '', /LOCAL RADAR HAZARD/);

  // When companion is idle/disconnected, speaks crisp directional warning via TTS
  const whenIdle = coordinateTier1Alert({
    detection: hazard,
    companionConnected: false,
    isModelSpeaking: false,
    voiceOutputEnabled: true,
    hapticFeedbackEnabled: true,
  });
  assert.equal(whenIdle.delivery, 'tts_interrupt');

  const cover = computeObjectCoverTransform(400, 250, 1280, 960);
  assert.equal(cover.renderedWidth, 400);
  assert.ok(cover.renderedHeight > 250);
  assert.ok(cover.offsetY < 0);
});
