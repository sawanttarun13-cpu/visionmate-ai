import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  CircleDashed,
  Footprints,
  Loader2,
  Mic,
  Radio,
  ShieldAlert,
  Volume2,
} from 'lucide-react';
import type { AppStatus } from '../types/vision';

interface StatusIndicatorProps {
  status: AppStatus;
  detailText?: string;
}

const STATUS_META: Record<
  AppStatus,
  { label: string; colorClass: string; Icon: typeof Camera }
> = {
  idle: {
    label: 'Ready',
    colorClass: 'text-slate-300',
    Icon: CircleDashed,
  },
  camera_initializing: {
    label: 'Starting camera',
    colorClass: 'text-teal-300',
    Icon: Loader2,
  },
  camera_active: {
    label: 'Camera active',
    colorClass: 'text-teal-300',
    Icon: Camera,
  },
  live_companion: {
    label: 'Live companion active',
    colorClass: 'text-teal-300',
    Icon: Radio,
  },
  live_walking: {
    label: 'Live walking active',
    colorClass: 'text-teal-300',
    Icon: Footprints,
  },
  image_captured: {
    label: 'Image captured',
    colorClass: 'text-teal-200',
    Icon: CheckCircle2,
  },
  analyzing: {
    label: 'Analyzing scene',
    colorClass: 'text-teal-300',
    Icon: Loader2,
  },
  listening: {
    label: 'Listening',
    colorClass: 'text-amber-300',
    Icon: Mic,
  },
  speaking: {
    label: 'Speaking response',
    colorClass: 'text-teal-300',
    Icon: Volume2,
  },
  response_ready: {
    label: 'Response ready',
    colorClass: 'text-emerald-300',
    Icon: CheckCircle2,
  },
  error: {
    label: 'Attention needed',
    colorClass: 'text-rose-300',
    Icon: AlertTriangle,
  },
  permission_denied: {
    label: 'Camera permission needed',
    colorClass: 'text-amber-300',
    Icon: ShieldAlert,
  },
};

export function StatusIndicator({ status, detailText }: StatusIndicatorProps) {
  const { label, colorClass, Icon } = STATUS_META[status];
  const isSpinning = status === 'analyzing' || status === 'camera_initializing';

  return (
    <div
      className="flex flex-wrap items-center gap-2 text-sm"
      role="status"
      aria-live="polite"
      data-testid="app-status"
      data-status={status}
    >
      <Icon
        className={`h-4 w-4 shrink-0 ${colorClass} ${isSpinning ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span className={`font-medium ${colorClass}`}>{label}</span>
      {detailText ? (
        <>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="text-slate-400">{detailText}</span>
        </>
      ) : null}
    </div>
  );
}
