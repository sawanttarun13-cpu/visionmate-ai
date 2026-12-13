import { FileText, MessageSquare, Search, ShieldAlert } from 'lucide-react';
import type { FeatureMode } from '../types/vision';

interface QuickActionGridProps {
  activeMode: FeatureMode;
  isAnalyzing: boolean;
  onSafetyScan: () => void;
  onReadText: () => void;
  onFindObject: () => void;
  onAskVisionMate: () => void;
}

export function QuickActionGrid({
  activeMode,
  isAnalyzing,
  onSafetyScan,
  onReadText,
  onFindObject,
  onAskVisionMate,
}: QuickActionGridProps) {
  const actions: Array<{
    id: FeatureMode;
    label: string;
    subtitle: string;
    Icon: typeof ShieldAlert;
    onClick: () => void;
    accentClass: string;
  }> = [
    {
      id: 'safety_scan',
      label: 'Safety Scan',
      subtitle: 'Check visible hazards',
      Icon: ShieldAlert,
      onClick: onSafetyScan,
      accentClass: 'text-amber-300',
    },
    {
      id: 'read_text',
      label: 'Read Text',
      subtitle: 'Signs, labels, menus',
      Icon: FileText,
      onClick: onReadText,
      accentClass: 'text-teal-300',
    },
    {
      id: 'find_object',
      label: 'Find Object',
      subtitle: 'Locate a specific item',
      Icon: Search,
      onClick: onFindObject,
      accentClass: 'text-sky-300',
    },
    {
      id: 'voice_assistant',
      label: 'Ask VisionMate',
      subtitle: 'Voice or text Q&A',
      Icon: MessageSquare,
      onClick: onAskVisionMate,
      accentClass: 'text-teal-300',
    },
  ];

  return (
    <div
      className="grid grid-cols-2 gap-3"
      role="group"
      aria-label="Quick visual assistant actions"
    >
      {actions.map(({ id, label, subtitle, Icon, onClick, accentClass }) => {
        const isCurrent = activeMode === id;
        return (
          <button
            key={id}
            type="button"
            disabled={isAnalyzing}
            onClick={onClick}
            className={`min-h-[64px] flex flex-col justify-center rounded-2xl border p-4 text-left transition-colors disabled:opacity-50 ${
              isCurrent
                ? 'border-teal-400/80 bg-[#1B2430] text-white'
                : 'border-slate-800 bg-[#161B22] text-slate-100 hover:border-slate-600 hover:bg-[#1B222C]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Icon className={`h-5 w-5 shrink-0 ${accentClass}`} aria-hidden="true" />
              <span className="text-sm sm:text-base font-bold leading-tight whitespace-nowrap">
                {label}
              </span>
            </div>
            <span className="mt-1 text-xs text-slate-400">{subtitle}</span>
          </button>
        );
      })}
    </div>
  );
}
