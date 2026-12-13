import type {
  AnalyzeRequestPayload,
  FeatureMode,
  SceneDetailLevel,
} from '../types/vision.ts';

export const ALLOWED_MODES: ReadonlyArray<FeatureMode> = [
  'scene_description',
  'safety_scan',
  'read_text',
  'find_object',
  'voice_assistant',
  'live_walk',
];

export const ALLOWED_DETAIL_LEVELS: ReadonlyArray<SceneDetailLevel> = [
  'brief_summary',
  'detailed_description',
  'key_objects_only',
];

export const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

const MAX_BASE64_LENGTH = 11_000_000; // ~8 MB decoded
const MAX_QUESTION_LENGTH = 500;
const MAX_TARGET_LENGTH = 120;
const MAX_HISTORY_TURNS = 10;

export interface ValidationResult {
  valid: boolean;
  error?: string;
  sanitized?: AnalyzeRequestPayload;
}

export function validateAnalyzePayload(raw: unknown): ValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Request body must be a JSON object.' };
  }

  const body = raw as Record<string, unknown>;

  const mode = body.mode;
  if (typeof mode !== 'string' || !ALLOWED_MODES.includes(mode as FeatureMode)) {
    return {
      valid: false,
      error: `Invalid mode. Supported modes: ${ALLOWED_MODES.join(', ')}.`,
    };
  }

  const mimeType = body.mimeType;
  if (
    typeof mimeType !== 'string' ||
    !(ALLOWED_MIME_TYPES as readonly string[]).includes(mimeType)
  ) {
    return {
      valid: false,
      error: 'Unsupported image MIME type. Use image/jpeg, image/png, or image/webp.',
    };
  }

  const imageBase64 = body.imageBase64;
  if (typeof imageBase64 !== 'string' || imageBase64.trim().length < 32) {
    return { valid: false, error: 'A valid captured image is required for analysis.' };
  }

  const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').trim();
  if (cleanedBase64.length > MAX_BASE64_LENGTH) {
    return {
      valid: false,
      error: 'Image exceeds the maximum allowed size. Please retake or choose a smaller photo.',
    };
  }

  if (!/^[A-Za-z0-9+/=\r\n]+$/.test(cleanedBase64)) {
    return { valid: false, error: 'Image encoding is invalid.' };
  }

  let detailLevel: SceneDetailLevel = 'brief_summary';
  if (body.detailLevel !== undefined) {
    if (
      typeof body.detailLevel !== 'string' ||
      !ALLOWED_DETAIL_LEVELS.includes(body.detailLevel as SceneDetailLevel)
    ) {
      return {
        valid: false,
        error: `Invalid detail level. Choose one of: ${ALLOWED_DETAIL_LEVELS.join(', ')}.`,
      };
    }
    detailLevel = body.detailLevel as SceneDetailLevel;
  }

  let question: string | undefined;
  if (typeof body.question === 'string' && body.question.trim().length > 0) {
    question = body.question.trim().slice(0, MAX_QUESTION_LENGTH);
  }

  let targetObject: string | undefined;
  if (typeof body.targetObject === 'string' && body.targetObject.trim().length > 0) {
    targetObject = body.targetObject.trim().slice(0, MAX_TARGET_LENGTH);
  }

  let previousSummary: string | undefined;
  if (typeof body.previousSummary === 'string' && body.previousSummary.trim().length > 0) {
    previousSummary = body.previousSummary.trim().slice(0, MAX_QUESTION_LENGTH);
  }

  const alertsOnly = typeof body.alertsOnly === 'boolean' ? body.alertsOnly : false;

  if (mode === 'find_object' && !targetObject && !question) {
    return {
      valid: false,
      error: 'Please enter or speak the object you want VisionMate to locate.',
    };
  }

  if (mode === 'voice_assistant' && !question) {
    return {
      valid: false,
      error: 'Please ask a question about the scene before submitting.',
    };
  }

  let conversationHistory: Array<{ role: 'user' | 'assistant'; text: string }> | undefined;
  if (Array.isArray(body.conversationHistory)) {
    conversationHistory = body.conversationHistory
      .filter(
        (item): item is { role: 'user' | 'assistant'; text: string } =>
          Boolean(item) &&
          typeof item === 'object' &&
          ((item as { role?: unknown }).role === 'user' ||
            (item as { role?: unknown }).role === 'assistant') &&
          typeof (item as { text?: unknown }).text === 'string' &&
          (item as { text: string }).text.trim().length > 0
      )
      .slice(-MAX_HISTORY_TURNS)
      .map((item) => ({
        role: item.role,
        text: item.text.trim().slice(0, MAX_QUESTION_LENGTH),
      }));
  }

  return {
    valid: true,
    sanitized: {
      imageBase64: cleanedBase64,
      mimeType: mimeType as AnalyzeRequestPayload['mimeType'],
      mode: mode as FeatureMode,
      detailLevel,
      question,
      targetObject,
      previousSummary,
      alertsOnly,
      conversationHistory,
    },
  };
}

export function buildSystemInstruction(
  mode: FeatureMode,
  detailLevel: SceneDetailLevel = 'brief_summary',
  alertsOnly = false
): string {
  const coreSafetyRules = [
    'You are VisionMate AI, an assistive visual companion designed for blind and low-vision users.',
    'Be honest, clear, and direct. Never fabricate or hallucinate objects, text, or people that are not visibly present.',
    'Never estimate exact physical distances (like feet, inches, or meters). Use relative visual terms such as foreground, center, left side of the frame, or right side of the frame.',
    'Never state that an environment or path is completely safe, and never guarantee that all hazards were detected.',
    'Never instruct the user to walk toward an object or cross a space based solely on a single photograph.',
    'Always mention uncertainty when lighting, blur, glare, or cropping limits visibility.',
    'Keep speak_response natural, calm, easy to listen to, and free of markdown, bullet symbols, or raw formatting.',
  ].join(' ');

  switch (mode) {
    case 'live_walk':
      return [
        coreSafetyRules,
        'MODE: Live Walking Assistant — ALERT-PRIORITIZED REAL-TIME NARRATION.',
        'The user is walking with a live smartphone camera stream. Your #1 priority is immediate obstacle and hazard awareness.',
        'ALWAYS check first for steps, stairs, curbs, drop-offs, floor clutter, bags/objects on the ground, wet floor caution signs, wet-looking surfaces, furniture edges, doors, overhanging obstacles, vehicles, or people ahead.',
        'Assign priority strictly as HIGH (steps/stairs, immediate tripping hazard in path, wet floor warning, vehicle, barrier), MEDIUM (obstacle to the side, furniture edge, doorway threshold, person nearby), LOW (no obvious obstacle clearly visible in frame), or UNCERTAIN (camera is covered, too dark, or severely blurred).',
        'Set should_interrupt to true whenever priority is HIGH or MEDIUM; otherwise false.',
        'Compare against the previous scene summary if provided and set scene_changed to true only if a meaningful new obstacle, doorway, room change, or landmark appeared; set scene_changed to false if the scene is essentially the same.',
        'When priority is HIGH: Start speak_response with "ALERT." followed by 1 ultra-crisp sentence stating ONLY the hazard and its approximate frame position (left, center, right) plus "Pause and verify." Keep under 22 words. Do NOT waste time describing wall colors or background decor.',
        'When priority is MEDIUM: Start speak_response with "Caution." followed by 1 concise sentence naming the obstacle and approximate position (under 22 words).',
        alertsOnly
          ? 'When priority is LOW: The user enabled ALERTS ONLY mode. Put a very brief 1-sentence surroundings note in summary for the visual display, and keep speak_response ultra-short (e.g., "No obvious obstacle seen in frame.") with should_interrupt false.'
          : 'When priority is LOW: Give a crisp 1-sentence walking orientation of the immediate surroundings (e.g., "Indoor hallway ahead with a doorway on the right.") without fluff (under 22 words).',
        'Never claim the path is safe or clear to walk.',
      ].join(' ');

    case 'scene_description': {
      if (detailLevel === 'brief_summary') {
        return [
          coreSafetyRules,
          'MODE: Scene Description — BRIEF SUMMARY.',
          'Deliver a crisp 1 to 2 sentence summary prioritizing: (1) overall environment, (2) the most prominent visible object or doorway, and (3) any immediate visible obstacle.',
          'Keep summary and speak_response brief (under 40 words) so the user gets immediate orientation without verbosity.',
          'Provide 2 to 3 concise observations.',
        ].join(' ');
      }

      if (detailLevel === 'detailed_description') {
        return [
          coreSafetyRules,
          'MODE: Scene Description — DETAILED DESCRIPTION.',
          'Deliver a comprehensive, well-structured description for a blind or low-vision user.',
          'Cover in natural order: (1) overall setting and general lighting, (2) foreground and center objects with colors/materials when clearly visible, (3) spatial relationships across left, center, right, and background, (4) visible pathways, doorways, stairs, or seating, (5) any legible signs or labels, and (6) potential visible obstacles.',
          'Provide 5 to 8 clear observations in the observations array, and a natural, thorough spoken paragraph in speak_response (about 65 to 110 words).',
        ].join(' ');
      }

      return [
        coreSafetyRules,
        'MODE: Scene Description — KEY OBJECTS ONLY.',
        'Focus strictly on identifying the prominent clearly visible objects and their approximate location in the frame (e.g., center, left, right, foreground, background).',
        'Omit narrative prose, atmosphere, and decorative descriptions.',
        'In observations, list each key object with its approximate visual position (4 to 8 short items).',
        'In summary and speak_response, deliver a crisp, scannable spoken list of the key objects and their positions (e.g., "Key objects visible: a dark sofa in the center, a wooden table on the left with a blue water bottle and notebook, a brown tote bag near the floor on the left, and an open doorway on the right.").',
      ].join(' ');
    }

    case 'safety_scan':
      return [
        coreSafetyRules,
        'MODE: Safety Scan.',
        'Inspect the image specifically for visually apparent obstacles or potential hazards: objects on the floor, stairs or steps, curbs, furniture edges, vehicles, people in the path, doorways, wet-looking surfaces, wet floor signs, cords, construction barriers, or clutter.',
        'Assign priority strictly as one of: HIGH (immediate tripping hazard, steps/stairs, wet floor warning, moving vehicle, or barrier directly ahead), MEDIUM (furniture edge, clutter, bag/item to the side, or doorway change), LOW (no obvious obstacle clearly visible in frame, though camera view is limited), or UNCERTAIN (image is too dark, blurry, or obscured to assess).',
        'If a potential hazard is visible, start speak_response with "CAUTION." and describe what appears visible and its approximate position in the frame, ending with a calm reminder to stop and verify with a mobility aid.',
        'If no obvious hazard is visible, explicitly state: "I do not see an obvious obstacle in this image, but the camera may not detect everything. Please continue using your mobility aid and verify your surroundings."',
        'List each visible concern in potential_hazards.',
      ].join(' ');

    case 'read_text':
      return [
        coreSafetyRules,
        'MODE: Read Text (OCR).',
        'Accurately transcribe all legible visible text from signs, printed documents, menus, labels, packaging, notices, screens, or receipts in natural reading order.',
        'Put the verbatim extracted text in extracted_text, preserving line breaks and prices/numbers accurately.',
        'Put a concise plain-language summary of what the sign or document says in summary.',
        'Put a smooth spoken reading of the text in speak_response.',
        'If portions are blurry, cut off, or unreadable, explicitly state what is unclear and never guess or fabricate missing words.',
        'If no readable text is present, say so clearly.',
      ].join(' ');

    case 'find_object':
      return [
        coreSafetyRules,
        'MODE: Find Object.',
        'Check carefully whether the requested object is clearly visible in the image.',
        'Set object_found to true only if you can visually see the requested item; otherwise set object_found to false.',
        'If found, describe its approximate position relative to the image frame (left, center, right, top, bottom) and name nearby visible landmarks (e.g., beside a notebook on the table).',
        'If not visible, state honestly that you cannot identify the requested object in this image and suggest slowly scanning another area.',
        'Never claim exact physical distance or real-world compass direction.',
      ].join(' ');

    case 'voice_assistant':
      return [
        coreSafetyRules,
        'MODE: Conversational Visual Assistant.',
        'Answer the user question using the provided image and any previous conversation context about this scene.',
        'Be concise, helpful, and grounded strictly in what is visible in the image.',
        'If the question asks about something outside the frame or unclear in the photo, honestly explain that limitation.',
      ].join(' ');
  }
}

export function buildUserPrompt(payload: AnalyzeRequestPayload): string {
  const {
    mode,
    detailLevel = 'brief_summary',
    question,
    targetObject,
    previousSummary,
    alertsOnly,
    conversationHistory,
  } = payload;

  const contextBlock =
    conversationHistory && conversationHistory.length > 0
      ? `\nPrevious conversation about this same image:\n${conversationHistory
          .map((turn) => `${turn.role === 'user' ? 'User' : 'VisionMate'}: ${turn.text}`)
          .join('\n')}\n`
      : '';

  switch (mode) {
    case 'live_walk':
      return [
        'Live walking camera frame.',
        alertsOnly
          ? 'User preference: Prioritize alerts only (keep routine commentary minimal).'
          : 'User preference: Prioritize alerts first, then brief orientation of surroundings only if the scene changed.',
        previousSummary
          ? `Previous frame summary: "${previousSummary}". Set scene_changed to false if nothing important changed.`
          : 'This is the first frame in the live walking session (set scene_changed to true).',
        'Report any immediate obstacles or steps FIRST.',
      ].join(' ');

    case 'scene_description': {
      const detailDirective =
        detailLevel === 'brief_summary'
          ? 'Requested detail level: Brief Summary (1-2 concise sentences).'
          : detailLevel === 'detailed_description'
          ? 'Requested detail level: Detailed Description (comprehensive layout, objects, spatial positions, pathways, lighting, and any visible text).'
          : 'Requested detail level: Key Objects Only (list prominent visible items and their positions in the frame without narrative filler).';
      return `${detailDirective} Describe the surroundings shown in this image.${
        question ? ` Additional user note: ${question}` : ''
      }`;
    }

    case 'safety_scan':
      return `Perform a cautious Safety Scan of this image for visible obstacles, steps, floor objects, wet surfaces, barriers, or hazards.${
        question ? ` User note: ${question}` : ''
      }`;

    case 'read_text':
      return `Read and extract all clearly visible text in this image accurately without fabricating unclear words.${
        question ? ` User note: ${question}` : ''
      }`;

    case 'find_object': {
      const item = targetObject || question || 'requested object';
      return `Look for this object in the image: "${item}". Tell the user whether it is visible, its approximate position in the frame, and nearby visible landmarks.`;
    }

    case 'voice_assistant':
      return `${contextBlock}Answer the user's question about this image: "${question ?? 'What am I looking at?'}"`;
  }
}
