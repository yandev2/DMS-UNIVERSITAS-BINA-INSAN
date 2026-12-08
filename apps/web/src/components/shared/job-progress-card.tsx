import { useRef } from 'react';
import { Database, HardDrive, RefreshCw, Server } from 'lucide-react';
import { AnimatedBeam } from '@/components/ui/animated-beam';
import { cn } from '@/lib/utils';

export interface JobProgressCardProps {
  title: string;
  stage: string;
  progress: number;
  className?: string;
}

/**
 * Kartu progres antrean background menggunakan AnimatedBeam + progress bar persentase.
 */
export function JobProgressCard({ title, stage, progress, className }: JobProgressCardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sourceRef = useRef<HTMLDivElement>(null);
  const workerRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);

  const clamped = Math.max(0, Math.min(100, Math.round(progress)));

  return (
    <div
      className={cn(
        'space-y-3 rounded-lg border border-info-border bg-info-bg/50 p-4 text-xs text-info-fg',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-info-fg" />
          <span>{title}</span>
        </div>
        <span className="rounded bg-info/20 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-info-fg">
          {clamped}%
        </span>
      </div>

      {/* AnimatedBeam4-style node pipeline */}
      <div
        ref={containerRef}
        className="relative flex items-center justify-between rounded-md border border-info-border/60 bg-background/70 px-6 py-3"
      >
        <div
          ref={sourceRef}
          className="z-10 flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card shadow-xs"
          title="Database & Sumber Data"
        >
          <Database className="h-4 w-4 text-info-fg" />
        </div>
        <div
          ref={workerRef}
          className="z-10 flex h-10 w-10 items-center justify-center rounded-full border border-info-border bg-info/15 shadow-xs"
          title="Background Queue Worker"
        >
          <Server className="h-4 w-4 text-info-fg" />
        </div>
        <div
          ref={targetRef}
          className="z-10 flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card shadow-xs"
          title="Penyimpanan Arsip"
        >
          <HardDrive className="h-4 w-4 text-success-fg" />
        </div>

        <AnimatedBeam
          containerRef={containerRef}
          fromRef={sourceRef}
          toRef={workerRef}
          duration={2}
          gradientStartColor="#0284c7"
          gradientStopColor="#38bdf8"
        />
        <AnimatedBeam
          containerRef={containerRef}
          fromRef={workerRef}
          toRef={targetRef}
          duration={2}
          delay={0.4}
          gradientStartColor="#38bdf8"
          gradientStopColor="#10b981"
        />
      </div>

      {/* Percentage Progress Bar */}
      <div className="space-y-1">
        <div className="h-2 w-full overflow-hidden rounded-full bg-info/20">
          <div
            className="h-full rounded-full bg-info transition-all duration-500 ease-out"
            style={{ width: `${clamped}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>{stage}</span>
          <span>Auto-refresh aktif</span>
        </div>
      </div>
    </div>
  );
}
