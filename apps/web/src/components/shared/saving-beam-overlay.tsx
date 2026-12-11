import { useEffect, useRef, useState } from 'react';
import { Laptop, Server } from 'lucide-react';
import { AnimatedBeam } from '@/components/ui/animated-beam';

export interface SavingBeamOverlayProps {
  open: boolean;
  title?: string;
  description?: string;
  progress?: number;
}

/**
 * Overlay progres penyimpanan berbasis `@shadcnuikit/animatedbeam1` (`Laptop` -> `AnimatedBeam` -> `Server`).
 * Menggunakan native `<dialog>` (`showModal()`) agar selalu tampil di Top Layer di atas modal `FormDialog`.
 */
export function SavingBeamOverlay({
  open,
  title = 'Menyimpan Data...',
  description = 'Mohon tunggu, sistem sedang mengirim data ke server.',
  progress,
}: SavingBeamOverlayProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fromRef = useRef<HTMLDivElement>(null);
  const toRef = useRef<HTMLDivElement>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      setDialogOpen(true);
    } else {
      setDialogOpen(false);
      if (dialog.open) {
        dialog.close();
      }
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    // Cegah ESC menutup indikator saat proses penyimpanan masih berjalan
    const handleCancel = (e: Event) => {
      e.preventDefault();
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
    };
  }, []);

  const clampedProgress =
    typeof progress === 'number' ? Math.max(5, Math.min(100, Math.round(progress))) : undefined;

  return (
    <dialog
      ref={dialogRef}
      aria-live="polite"
      aria-busy={open}
      className="m-auto w-[calc(100%-2rem)] max-w-md overflow-visible rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-scrim/55 backdrop:backdrop-blur-xs"
    >
      {open && dialogOpen ? (
        <div role="status" className="p-6">
          {/* Animasi @shadcnuikit/animatedbeam1: Laptop -> Server */}
          <div
            ref={containerRef}
            className="relative mx-auto flex w-full max-w-xs items-center justify-between px-4 py-5"
          >
            <div className="z-10 flex flex-col items-center gap-1.5">
              <div
                ref={fromRef}
                className="flex size-14 items-center justify-center rounded-full border border-primary/40 bg-background text-primary shadow-sm ring-4 ring-primary/10"
              >
                <Laptop className="size-6" />
              </div>
              <span className="text-[10.5px] font-medium text-muted-foreground">Perangkat</span>
            </div>

            <div className="z-10 flex flex-col items-center gap-1.5">
              <div
                ref={toRef}
                className="flex size-14 items-center justify-center rounded-full border border-info-border bg-background text-info-fg shadow-sm ring-4 ring-info/10"
              >
                <Server className="size-6 animate-pulse motion-reduce:animate-none" />
              </div>
              <span className="text-[10.5px] font-medium text-muted-foreground">Server DMS</span>
            </div>

            <AnimatedBeam
              containerRef={containerRef}
              fromRef={fromRef}
              toRef={toRef}
              curvature={-18}
              duration={1.5}
              beamLength={28}
              pathWidth={2.5}
              pathOpacity={0.25}
              gradientStartColor="var(--primary)"
              gradientStopColor="var(--info)"
            />
            <AnimatedBeam
              containerRef={containerRef}
              fromRef={fromRef}
              toRef={toRef}
              curvature={18}
              reverse
              duration={1.8}
              delay={0.6}
              beamLength={22}
              pathWidth={2}
              pathOpacity={0.18}
              gradientStartColor="var(--info)"
              gradientStopColor="var(--success)"
            />
          </div>

          {/* Status & Progress Bar */}
          <div className="mt-2 space-y-2 text-center">
            <p className="text-sm font-semibold text-foreground">{title}</p>
            <p className="truncate text-xs text-muted-foreground" title={description}>
              {description}
            </p>

            <div className="pt-2">
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                {clampedProgress !== undefined ? (
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-primary via-info to-primary transition-all duration-300 ease-out motion-reduce:transition-none"
                    style={{ width: `${clampedProgress}%` }}
                  />
                ) : (
                  <div className="h-full w-1/2 animate-pulse rounded-full bg-primary/80 motion-reduce:animate-none" />
                )}
              </div>
              {clampedProgress !== undefined ? (
                <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums text-muted-foreground">
                  <span>Memproses penyimpanan...</span>
                  <span className="font-semibold text-primary">{clampedProgress}%</span>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
