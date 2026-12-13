import type { FeatureMode, SceneDetailLevel } from '../types/vision';

export type VoiceCommandIntent =
  | {
      type: 'live_walk_control';
      action: 'start' | 'stop' | 'alerts_only_on' | 'alerts_only_off';
      rawTranscript: string;
    }
  | {
      type: 'set_detail_level';
      detailLevel: SceneDetailLevel;
      alsoDescribe: boolean;
      rawTranscript: string;
    }
  | {
      type: 'run_mode';
      mode: FeatureMode;
      detailLevel?: SceneDetailLevel;
      targetObject?: string;
      question?: string;
      rawTranscript: string;
    }
  | {
      type: 'playback';
      action: 'repeat' | 'stop';
      rawTranscript: string;
    }
  | {
      type: 'ask_question';
      question: string;
      rawTranscript: string;
    };

/**
 * Parses spoken voice input into actionable VisionMate commands, including
 * live walking mode control, alert-only filtering, scene detail levels,
 * feature triggers, playback control, or general scene questions.
 */
export function parseVoiceCommand(transcript: string): VoiceCommandIntent {
  const rawTranscript = transcript.trim();
  const normalized = rawTranscript.toLowerCase().replace(/[?.!,]+$/g, '').trim();

  if (!normalized) {
    return {
      type: 'ask_question',
      question: 'What am I looking at?',
      rawTranscript,
    };
  }

  // Live walking & companion control commands
  if (
    /\b(start live companion|start companion|live companion|start live walking|start walking mode|live walking mode|start live mode|walk with me|turn on live camera)\b/.test(
      normalized
    )
  ) {
    return { type: 'live_walk_control', action: 'start', rawTranscript };
  }
  if (
    /\b(stop live companion|stop companion|stop live walking|stop walking mode|exit live mode|stop live mode|pause live walking)\b/.test(
      normalized
    )
  ) {
    return { type: 'live_walk_control', action: 'stop', rawTranscript };
  }
  if (/\b(alerts? only|only alerts?|prioritize alerts? only)\b/.test(normalized)) {
    return { type: 'live_walk_control', action: 'alerts_only_on', rawTranscript };
  }
  if (/\b(alerts? and surroundings|full walking narration|narrate surroundings)\b/.test(normalized)) {
    return { type: 'live_walk_control', action: 'alerts_only_off', rawTranscript };
  }

  // Playback commands
  if (/^(stop|stop speaking|be quiet|silence|mute|cancel speech)$/.test(normalized)) {
    return { type: 'playback', action: 'stop', rawTranscript };
  }
  if (/^(repeat|repeat that|say that again|repeat response)$/.test(normalized)) {
    return { type: 'playback', action: 'repeat', rawTranscript };
  }

  // Detect requested scene detail level
  let detectedDetail: SceneDetailLevel | undefined;
  if (
    /\b(key objects? only|objects? only|just( the)?( key)? objects|list( key| main)? objects)\b/.test(
      normalized
    )
  ) {
    detectedDetail = 'key_objects_only';
  } else if (
    /\b(detailed description|detailed mode|in detail|more detail|full description|describe.*detail)\b/.test(
      normalized
    )
  ) {
    detectedDetail = 'detailed_description';
  } else if (
    /\b(brief summary|brief description|brief mode|short summary|quick summary|keep it brief)\b/.test(
      normalized
    )
  ) {
    detectedDetail = 'brief_summary';
  }

  const mentionsSceneTrigger =
    /\b(describe|surroundings|around me|this room|scene|what do you see|what am i looking at)\b/.test(
      normalized
    );

  // Explicit detail-level switch (either standalone or combined with describe surroundings)
  if (detectedDetail) {
    const isPureSettingChange =
      /^(set|switch|change|use|select)?\s*(scene\s*)?(detail|mode|description)?\s*(level)?\s*(to)?\s*(brief summary|brief mode|short summary|detailed description|detailed mode|key objects? only|objects? only)$/.test(
        normalized
      );
    return {
      type: 'set_detail_level',
      detailLevel: detectedDetail,
      alsoDescribe: !isPureSettingChange || mentionsSceneTrigger,
      rawTranscript,
    };
  }

  // Safety scan voice triggers
  if (
    /\b(safety scan|scan for hazards?|check hazards?|check for obstacles?|any obstacles?|is anything in my way)\b/.test(
      normalized
    )
  ) {
    return {
      type: 'run_mode',
      mode: 'safety_scan',
      question: rawTranscript,
      rawTranscript,
    };
  }

  // Read text / OCR voice triggers
  if (
    /\b(read text|read that|read this|read the sign|read sign|read label|read menu|what does (it|that|this|the sign) say)\b/.test(
      normalized
    )
  ) {
    return {
      type: 'run_mode',
      mode: 'read_text',
      question: rawTranscript,
      rawTranscript,
    };
  }

  // Find object voice triggers
  const findMatch = normalized.match(
    /^(?:please\s+)?(?:find|locate|where is|where are|look for|spot)\s+(?:my\s+|the\s+|a\s+|an\s+)?(.+)$/
  );
  if (findMatch && findMatch[1]) {
    const target = findMatch[1].trim();
    if (target.length > 0 && target !== 'object') {
      return {
        type: 'run_mode',
        mode: 'find_object',
        targetObject: target,
        question: rawTranscript,
        rawTranscript,
      };
    }
  }

  // Scene description triggers
  if (
    /^(?:please\s+)?(?:describe (?:my )?surroundings|describe this (?:room|scene|area|place)|describe what you see)$/.test(
      normalized
    )
  ) {
    return {
      type: 'run_mode',
      mode: 'scene_description',
      rawTranscript,
    };
  }

  // Default: conversational question about the current image
  return {
    type: 'ask_question',
    question: rawTranscript,
    rawTranscript,
  };
}
