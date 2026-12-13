import type {
  AnalysisResult,
  FeatureMode,
  SafetyPriority,
  SceneDetailLevel,
} from '../types/vision.ts';

const VALID_PRIORITIES: ReadonlySet<SafetyPriority> = new Set([
  'HIGH',
  'MEDIUM',
  'LOW',
  'UNCERTAIN',
]);

const DEFAULT_CONFIDENCE_NOTE =
  'Visual interpretation may be incomplete. Please verify your surroundings directly.';

const SAFE_CLAIM_PATTERNS = [
  /\b(path|route|way|area|floor|environment)\s+is\s+(completely\s+|totally\s+|100%\s+)?safe\b/gi,
  /\bsafe\s+to\s+(walk|proceed|move|cross|step)\b/gi,
  /\bno\s+hazards?\s+(exist|present|at\s+all)\b/gi,
];

export const NO_HAZARD_STANDARD_NOTE =
  'I do not see an obvious obstacle in this image, but the camera may not detect everything. Please continue using your mobility aid and verify your surroundings.';

export function sanitizeSafetyLanguage(text: string): string {
  let sanitized = text.trim();
  for (const pattern of SAFE_CLAIM_PATTERNS) {
    if (pattern.test(sanitized)) {
      sanitized = sanitized.replace(
        pattern,
        'no obvious obstacle is visible in this frame, though you should still verify with your mobility aid'
      );
    }
  }
  return sanitized;
}

function normalizeStringArray(input: unknown): string[] {
  if (!Array.isArray(input)) {
    return [];
  }
  return input
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim());
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export interface ParseOptions {
  mode: FeatureMode;
  detailLevel?: SceneDetailLevel;
  userQuestion?: string;
  targetObject?: string;
  id?: string;
  timestamp?: string;
}

export function parseGeminiAnalysisResponse(
  rawText: string,
  options: ParseOptions
): AnalysisResult {
  const id =
    options.id ??
    `vm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const timestamp = options.timestamp ?? new Date().toISOString();
  const cleaned = stripCodeFences(rawText || '');

  let parsed: Record<string, unknown> | null = null;
  if (cleaned.startsWith('{') && cleaned.endsWith('}')) {
    try {
      const candidate = JSON.parse(cleaned);
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        parsed = candidate as Record<string, unknown>;
      }
    } catch {
      parsed = null;
    }
  }

  if (!parsed) {
    const plain = sanitizeSafetyLanguage(
      cleaned ||
        (options.mode === 'safety_scan'
          ? NO_HAZARD_STANDARD_NOTE
          : 'I could not interpret this image clearly. Please try capturing another photo with steady lighting.')
    );

    return {
      id,
      mode: options.mode,
      detailLevel: options.mode === 'scene_description' ? options.detailLevel : undefined,
      summary: plain,
      observations: [],
      potential_hazards: [],
      priority: options.mode === 'safety_scan' ? 'UNCERTAIN' : undefined,
      extracted_text: options.mode === 'read_text' ? plain : undefined,
      confidence_note: DEFAULT_CONFIDENCE_NOTE,
      speak_response: plain,
      userQuestion: options.userQuestion,
      targetObject: options.targetObject,
      timestamp,
    };
  }

  const rawSummary =
    typeof parsed.summary === 'string' && parsed.summary.trim().length > 0
      ? parsed.summary.trim()
      : '';
  const rawSpeak =
    typeof parsed.speak_response === 'string' && parsed.speak_response.trim().length > 0
      ? parsed.speak_response.trim()
      : rawSummary;

  const observations = normalizeStringArray(parsed.observations);
  const potentialHazards = normalizeStringArray(parsed.potential_hazards);
  const confidenceNote =
    typeof parsed.confidence_note === 'string' && parsed.confidence_note.trim().length > 0
      ? parsed.confidence_note.trim()
      : DEFAULT_CONFIDENCE_NOTE;

  let priority: SafetyPriority | undefined;
  if (options.mode === 'safety_scan' || options.mode === 'live_walk') {
    const rawPriority =
      typeof parsed.priority === 'string'
        ? (parsed.priority.trim().toUpperCase() as SafetyPriority)
        : undefined;
    if (rawPriority && VALID_PRIORITIES.has(rawPriority)) {
      priority = rawPriority;
    } else if (potentialHazards.length > 0) {
      priority = 'MEDIUM';
    } else {
      priority = 'LOW';
    }
  }

  const sceneChanged =
    typeof parsed.scene_changed === 'boolean' ? parsed.scene_changed : true;

  const shouldInterrupt =
    typeof parsed.should_interrupt === 'boolean'
      ? parsed.should_interrupt
      : priority === 'HIGH' || priority === 'MEDIUM';

  const extractedText =
    typeof parsed.extracted_text === 'string' && parsed.extracted_text.trim().length > 0
      ? parsed.extracted_text.trim()
      : undefined;

  const objectFound =
    typeof parsed.object_found === 'boolean' ? parsed.object_found : undefined;

  let summary = sanitizeSafetyLanguage(
    rawSummary ||
      (options.mode === 'safety_scan' && potentialHazards.length === 0
        ? NO_HAZARD_STANDARD_NOTE
        : observations.join('. ') || 'Analysis completed.')
  );

  let speakResponse = sanitizeSafetyLanguage(rawSpeak || summary);

  if (options.mode === 'safety_scan' && potentialHazards.length === 0 && priority === 'LOW') {
    if (!/mobility aid|may not detect/i.test(speakResponse)) {
      speakResponse = `${speakResponse} Please continue using your mobility aid and verify your surroundings.`;
    }
    if (!/mobility aid|may not detect/i.test(summary)) {
      summary = `${summary} The camera may not detect everything; continue using your mobility aid.`;
    }
  }

  return {
    id,
    mode: options.mode,
    detailLevel: options.mode === 'scene_description' ? options.detailLevel : undefined,
    summary,
    observations,
    potential_hazards: potentialHazards,
    priority,
    scene_changed: options.mode === 'live_walk' ? sceneChanged : undefined,
    should_interrupt: options.mode === 'live_walk' ? shouldInterrupt : undefined,
    extracted_text: extractedText,
    object_found: objectFound,
    confidence_note: confidenceNote,
    speak_response: speakResponse,
    userQuestion: options.userQuestion,
    targetObject: options.targetObject,
    timestamp,
  };
}
