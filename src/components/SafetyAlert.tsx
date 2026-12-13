import { AlertOctagon, AlertTriangle, HelpCircle, ShieldCheck } from 'lucide-react';
import type { SafetyPriority } from '../types/vision';

interface SafetyAlertProps {
  priority: SafetyPriority;
  hazards: string[];
}

const PRIORITY_STYLES: Record<
  SafetyPriority,
  {
    heading: string;
    containerClass: string;
    headingClass: string;
    Icon: typeof AlertOctagon;
  }
> = {
  HIGH: {
    heading: 'Priority: High — Visible Obstacle or Hazard',
    containerClass: 'border-rose-500/60 bg-rose-950/40 text-rose-100',
    headingClass: 'text-rose-200',
    Icon: AlertOctagon,
  },
  MEDIUM: {
    heading: 'Priority: Medium — Potential Obstacle Nearby',
    containerClass: 'border-amber-500/60 bg-amber-950/35 text-amber-100',
    headingClass: 'text-amber-200',
    Icon: AlertTriangle,
  },
  LOW: {
    heading: 'Priority: Low — No Obvious Obstacle Seen in Frame',
    containerClass: 'border-teal-500/50 bg-teal-950/30 text-teal-100',
    headingClass: 'text-teal-200',
    Icon: ShieldCheck,
  },
  UNCERTAIN: {
    heading: 'Priority: Uncertain — Limited Visual Clarity',
    containerClass: 'border-amber-400/50 bg-slate-900/90 text-amber-100',
    headingClass: 'text-amber-200',
    Icon: HelpCircle,
  },
};

export function SafetyAlert({ priority, hazards }: SafetyAlertProps) {
  const { heading, containerClass, headingClass, Icon } = PRIORITY_STYLES[priority];

  return (
    <div
      role="alert"
      className={`rounded-xl border p-4 space-y-2.5 ${containerClass}`}
      data-testid="safety-alert"
      data-priority={priority}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
        <p className={`text-sm font-bold leading-snug ${headingClass}`}>{heading}</p>
      </div>

      {hazards.length > 0 ? (
        <ul className="list-disc pl-6 space-y-1 text-sm leading-relaxed">
          {hazards.map((hazard, index) => (
            <li key={`${hazard}-${index}`}>{hazard}</li>
          ))}
        </ul>
      ) : null}

      <p className="text-xs leading-relaxed opacity-90">
        Camera analysis cannot guarantee hazard detection or confirm a safe route. Always verify
        your surroundings using your mobility aid.
      </p>
    </div>
  );
}
