import { AlignLeft, List, Sparkles } from 'lucide-react';
import {
  SCENE_DETAIL_OPTIONS,
  type SceneDetailLevel,
} from '../types/vision';

interface SceneDetailSelectorProps {
  value: SceneDetailLevel;
  onChange: (level: SceneDetailLevel) => void;
  disabled?: boolean;
  compact?: boolean;
}

const OPTION_ICONS: Record<SceneDetailLevel, typeof AlignLeft> = {
  brief_summary: Sparkles,
  detailed_description: AlignLeft,
  key_objects_only: List,
};

export function SceneDetailSelector({
  value,
  onChange,
  disabled = false,
  compact = false,
}: SceneDetailSelectorProps) {
  const selectedOption = SCENE_DETAIL_OPTIONS.find((opt) => opt.value === value);

  return (
    <div className="space-y-2.5" role="group" aria-labelledby="scene-detail-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span
          id="scene-detail-heading"
          className="text-sm font-semibold text-slate-200"
        >
          Description detail level
        </span>
        {!compact && selectedOption ? (
          <span className="text-xs text-slate-400">
            Voice: &ldquo;Brief summary&rdquo;, &ldquo;Detailed description&rdquo;, or &ldquo;Key objects only&rdquo;
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {SCENE_DETAIL_OPTIONS.map((option) => {
          const isSelected = option.value === value;
          const Icon = OPTION_ICONS[option.value];
          return (
            <button
              key={option.value}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              onClick={() => onChange(option.value)}
              className={`min-h-[48px] flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-50 ${
                isSelected
                  ? 'border-teal-400 bg-teal-400/15 text-teal-200'
                  : 'border-slate-700/80 bg-[#161B22] text-slate-300 hover:border-slate-500 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{option.label}</span>
            </button>
          );
        })}
      </div>

      {!compact && selectedOption ? (
        <p className="text-xs leading-relaxed text-slate-400">
          {selectedOption.shortDescription}
        </p>
      ) : null}
    </div>
  );
}
