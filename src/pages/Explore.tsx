import { ArrowRight, Eye, FileText, Footprints, Mic, Search, ShieldAlert } from 'lucide-react';
import { SAMPLE_SCENES } from '../data/sampleScenes';
import {
  FEATURE_MODE_LABELS,
  type FeatureMode,
  type SampleScene,
  type SceneDetailLevel,
} from '../types/vision';
import { SceneDetailSelector } from '../components/SceneDetailSelector';

interface ExploreProps {
  detailLevel: SceneDetailLevel;
  onDetailLevelChange: (level: SceneDetailLevel) => void;
  onLaunchMode: (mode: FeatureMode) => void;
  onTrySampleScene: (scene: SampleScene) => void;
}

const ASSISTIVE_MODES: ReadonlyArray<{
  mode: FeatureMode;
  title: string;
  description: string;
  voiceTip: string;
  Icon: typeof Eye;
}> = [
  {
    mode: 'live_walk',
    title: 'Live Companion & Walking Radar',
    description:
      'Combines real-time hands-free Gemini voice + 1 FPS live vision (with instant voice barge-in) and <100ms on-device obstacle detection with vibration, plus a Low-Data Snapshot fallback.',
    voiceTip: 'Say "Start live companion", "Alerts only", or "Stop live companion"',
    Icon: Footprints,
  },
  {
    mode: 'scene_description',
    title: 'Describe Surroundings',
    description:
      'Hear the layout of a room, important furniture, spatial relationships, doorways, and visible text. Customize verbosity with Brief Summary, Detailed Description, or Key Objects Only.',
    voiceTip: 'Say "Describe surroundings", "Detailed description", or "Key objects only"',
    Icon: Eye,
  },
  {
    mode: 'safety_scan',
    title: 'Safety Scan',
    description:
      'Checks the captured frame for visible floor obstacles, stairs, steps, wet floor warnings, furniture edges, or barriers. Always reports cautious priority levels without guaranteeing a safe path.',
    voiceTip: 'Say "Safety scan" or "Check for obstacles"',
    Icon: ShieldAlert,
  },
  {
    mode: 'read_text',
    title: 'Read Text / OCR',
    description:
      'Extracts and reads aloud signs, menus, packaging, notices, screens, and receipts. Switch between full verbatim text and a short summary anytime.',
    voiceTip: 'Say "Read text" or "What does that sign say?"',
    Icon: FileText,
  },
  {
    mode: 'find_object',
    title: 'Find Object',
    description:
      'Search for a specific item such as a water bottle, bag, chair, phone, or doorway. Describes its approximate position in the frame and nearby visible landmarks.',
    voiceTip: 'Say "Find my water bottle" or "Where is the chair?"',
    Icon: Search,
  },
  {
    mode: 'voice_assistant',
    title: 'Ask VisionMate',
    description:
      'Ask natural follow-up questions about the current captured photo while keeping conversational context, using either voice input or accessible text.',
    voiceTip: 'Say "What is on the table?" or "Explain the scene in more detail"',
    Icon: Mic,
  },
];

export function Explore({
  detailLevel,
  onDetailLevelChange,
  onLaunchMode,
  onTrySampleScene,
}: ExploreProps) {
  return (
    <div className="space-y-8">
      <div className="space-y-1.5 border-b border-slate-800/80 pb-4">
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
          Explore Assistive Modes
        </h1>
        <p className="text-sm text-slate-400 max-w-2xl">
          Choose a visual assistance mode, adjust how detailed scene descriptions should be, or
          try live Gemini analysis with a sample test photograph.
        </p>
      </div>

      {/* Scene Detail Level Preferences Card */}
      <section
        aria-label="Scene description detail level preference"
        className="rounded-2xl border border-slate-800 bg-[#161B22] p-5 space-y-3"
      >
        <h2 className="text-base font-bold text-white">Scene Description Detail Preference</h2>
        <p className="text-sm text-slate-400">
          Control how much information VisionMate AI speaks whenever you activate Describe
          Surroundings.
        </p>
        <SceneDetailSelector value={detailLevel} onChange={onDetailLevelChange} />
      </section>

      {/* Core Modes Grid */}
      <section aria-label="Core assistive capabilities" className="space-y-4">
        <h2 className="text-lg font-bold text-white">Core Modes</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {ASSISTIVE_MODES.map(({ mode, title, description, voiceTip, Icon }) => (
            <article
              key={mode}
              className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#161B22] p-5 space-y-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-[#0E1116]">
                    <Icon className="h-5 w-5 text-teal-300" aria-hidden="true" />
                  </div>
                  <h3 className="text-base font-bold text-white">{title}</h3>
                </div>
                <p className="text-sm leading-relaxed text-slate-300">{description}</p>
                <p className="text-xs text-slate-400">{voiceTip}</p>
              </div>

              <button
                type="button"
                onClick={() => onLaunchMode(mode)}
                className="min-h-[48px] w-full inline-flex items-center justify-between rounded-xl border border-slate-700 bg-[#0E1116] px-4 py-2.5 text-sm font-semibold text-teal-200 hover:border-teal-400 hover:bg-[#131C24] transition-colors"
              >
                <span>Open {title}</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </article>
          ))}
        </div>
      </section>

      {/* Sample Test Scenes for evaluation without a physical camera */}
      <section aria-label="Sample test scenes" className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-white">Sample Test Scenes</h2>
          <p className="mt-1 text-sm text-slate-400">
            Testing on a desktop or without a live camera? Load any photograph below to run real
            Gemini multimodal analysis immediately.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {SAMPLE_SCENES.map((scene) => (
            <article
              key={scene.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#161B22]"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#0B0E13]">
                <img
                  src={scene.imageUrl}
                  alt={scene.alt}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex flex-1 flex-col justify-between p-4 space-y-4">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-teal-300">
                    Recommended · {FEATURE_MODE_LABELS[scene.recommendedMode]}
                  </p>
                  <h3 className="text-base font-bold text-white">{scene.title}</h3>
                  <p className="text-xs leading-relaxed text-slate-400">{scene.description}</p>
                </div>

                <button
                  type="button"
                  onClick={() => onTrySampleScene(scene)}
                  className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-400 px-4 py-2.5 text-sm font-bold text-[#042F2E] hover:bg-teal-300 transition-colors"
                >
                  <span>Load Scene &amp; Analyze</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
