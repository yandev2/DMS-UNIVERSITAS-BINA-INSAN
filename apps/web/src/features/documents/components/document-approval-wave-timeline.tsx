import { createRef, useMemo, useRef } from 'react';
import {
  Check,
  Clock,
  FileCheck2,
  FileSignature,
  RotateCcw,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { AnimatedBeam } from '@/components/ui/animated-beam';
import { cn } from '@/lib/utils';

export type WaveStepState = 'completed' | 'active' | 'revision' | 'rejected' | 'waiting';

export interface WaveTimelineStep {
  id: string;
  stageLabel: string;
  title: string;
  subtitle: string;
  timestamp: string | null;
  state: WaveStepState;
  icon: 'submitted' | 'approval' | 'numbered' | 'wet_signature';
}

export interface DocumentApprovalWaveTimelineProps {
  steps: readonly WaveTimelineStep[];
}

const STATE_STYLES: Record<
  WaveStepState,
  {
    node: string;
    stageText: string;
    beamStart: string;
    beamStop: string;
    pathColor: string;
  }
> = {
  completed: {
    node: 'border-success-border bg-success-bg text-success-fg',
    stageText: 'text-success-fg',
    beamStart: '#34b88a',
    beamStop: '#639cf5',
    pathColor: '#34b88a',
  },
  active: {
    node: 'border-primary bg-primary/15 text-primary ring-4 ring-primary/15',
    stageText: 'text-primary',
    beamStart: '#639cf5',
    beamStop: '#8b8cf8',
    pathColor: '#639cf5',
  },
  revision: {
    node: 'border-warning-border bg-warning-bg text-warning-fg ring-4 ring-warning/15',
    stageText: 'text-warning-fg',
    beamStart: '#d99b43',
    beamStop: '#f59e0b',
    pathColor: '#d99b43',
  },
  rejected: {
    node: 'border-destructive/60 bg-destructive/15 text-destructive',
    stageText: 'text-destructive',
    beamStart: '#e05d6f',
    beamStop: '#e05d6f',
    pathColor: '#e05d6f',
  },
  waiting: {
    node: 'border-border bg-muted/60 text-muted-foreground',
    stageText: 'text-muted-foreground',
    beamStart: '#94a3b8',
    beamStop: '#94a3b8',
    pathColor: 'var(--border)',
  },
};

function renderStepIcon(step: WaveTimelineStep) {
  if (step.state === 'completed') return <Check className="h-4 w-4 stroke-[2.5]" />;
  if (step.state === 'rejected') return <XCircle className="h-4 w-4" />;
  if (step.state === 'revision') return <RotateCcw className="h-4 w-4" />;

  switch (step.icon) {
    case 'submitted':
      return <Send className="h-4 w-4" />;
    case 'numbered':
      return <ShieldCheck className="h-4 w-4" />;
    case 'wet_signature':
      return <FileSignature className="h-4 w-4" />;
    default:
      return step.state === 'active' ? (
        <FileCheck2 className="h-4 w-4" />
      ) : (
        <Clock className="h-4 w-4" />
      );
  }
}

/**
 * Timeline persetujuan vertikal berbasis `@shadcnuikit/animatedbeam9` (`AnimatedBeam`).
 * Menampilkan alur berjenjang dari atas ke bawah lengkap dengan nama pejabat, jabatan/unit, dan waktu.
 */
export function DocumentApprovalWaveTimeline({ steps }: DocumentApprovalWaveTimelineProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const refs = useMemo(() => steps.map(() => createRef<HTMLDivElement>()), [steps]);

  if (steps.length === 0) return null;

  return (
    <div ref={containerRef} className="relative isolate flex w-full flex-col gap-5 py-1">
      {steps.map((step, index) => {
        const style = STATE_STYLES[step.state];
        return (
          <div key={step.id} className="relative z-10 flex min-w-0 items-start gap-2.5 sm:gap-3">
            <div
              ref={refs[index]}
              className={cn(
                'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border bg-card transition-colors sm:h-10 sm:w-10',
                style.node,
              )}
            >
              {renderStepIcon(step)}
            </div>

            <div className="min-w-0 flex-1 rounded-lg border border-border/70 bg-muted/20 px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                <span
                  className={cn(
                    'text-[10.5px] font-bold uppercase tracking-wider',
                    style.stageText,
                  )}
                >
                  {step.stageLabel}
                </span>
                <span className="shrink-0 text-[10.5px] tabular-nums text-muted-foreground">
                  {step.timestamp ?? 'Menunggu'}
                </span>
              </div>
              <div
                className="mt-0.5 truncate text-xs font-semibold text-foreground"
                title={step.title}
              >
                {step.title}
              </div>
              <div
                className="mt-0.5 line-clamp-2 break-words text-[11px] leading-snug text-muted-foreground"
                title={step.subtitle}
              >
                {step.subtitle}
              </div>
            </div>
          </div>
        );
      })}

      {/* AnimatedBeam vertikal menghubungkan setiap tahap dari atas ke bawah */}
      {steps.slice(1).map((nextStep, index) => {
        const prevStep = steps[index];
        const fromRef = refs[index];
        const toRef = refs[index + 1];
        if (!prevStep || !fromRef || !toRef) return null;
        const style = STATE_STYLES[prevStep.state];
        const isFlowing = prevStep.state === 'completed' || nextStep.state === 'active';

        return (
          <AnimatedBeam
            key={`${prevStep.id}-${nextStep.id}`}
            containerRef={containerRef}
            fromRef={fromRef}
            toRef={toRef}
            fromAnchor="bottom"
            toAnchor="top"
            duration={1.5}
            delay={index * 0.4}
            beamLength={35}
            pathWidth={2}
            pathOpacity={prevStep.state === 'waiting' ? 0.25 : 0.45}
            pathColor={style.pathColor}
            gradientStartColor={style.beamStart}
            gradientStopColor={style.beamStop}
            animated={isFlowing}
          />
        );
      })}
    </div>
  );
}
