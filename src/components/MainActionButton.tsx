import { Eye, Loader2 } from 'lucide-react';
import { DETAIL_LEVEL_LABELS, type SceneDetailLevel } from '../types/vision';

interface MainActionButtonProps {
  detailLevel: SceneDetailLevel;
  isAnalyzing: boolean;
  hasImageSource: boolean;
  onClick: () => void;
}

export function MainActionButton({
  detailLevel,
  isAnalyzing,
  hasImageSource,
  onClick,
}: MainActionButtonProps) {
  const detailLabel = DETAIL_LEVEL_LABELS[detailLevel];

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isAnalyzing}
      aria-busy={isAnalyzing}
      aria-label={`Describe My Surroundings using ${detailLabel}`}
      className="w-full min-h-[56px] flex items-center justify-between gap-4 rounded-2xl border border-teal-400/70 bg-teal-400/15 px-5 py-3.5 text-left text-white hover:bg-teal-400/25 active:scale-[0.99] transition-all disabled:opacity-60 disabled:cursor-not-allowed"
    >
      <span className="flex items-center gap-3.5 min-w-0">
        {isAnalyzing ? (
          <Loader2 className="h-6 w-6 shrink-0 animate-spin text-teal-300" aria-hidden="true" />
        ) : (
          <Eye className="h-6 w-6 shrink-0 text-teal-300" aria-hidden="true" />
        )}
        <span className="min-w-0">
          <span className="block text-base font-extrabold tracking-tight leading-snug text-white">
            {isAnalyzing ? 'Analyzing Surroundings...' : 'Describe My Surroundings'}
          </span>
          <span className="block text-xs font-medium text-teal-200/85">
            {hasImageSource
              ? `On-demand snapshot · ${detailLabel}`
              : `Uses live camera or photo · ${detailLabel}`}
          </span>
        </span>
      </span>
    </button>
  );
}
