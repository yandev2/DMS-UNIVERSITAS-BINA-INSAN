import * as React from 'react';
import { cn } from '@/lib/utils';

export type BeamAnchor = 'center' | 'top' | 'bottom' | 'left' | 'right';
export type BeamPathType = 'curve' | 'orthogonal';

type AnimatedBeamProps = Omit<React.ComponentProps<'svg'>, 'ref'> & {
  /** Kontainer relatif tempat garis SVG digambar. */
  containerRef: React.RefObject<HTMLElement | null>;
  /** Elemen asal garis (unit induk). */
  fromRef: React.RefObject<HTMLElement | null>;
  /** Elemen tujuan garis (sub-unit). */
  toRef: React.RefObject<HTMLElement | null>;
  /** Titik jangkar pada elemen asal (default: center). */
  fromAnchor?: BeamAnchor;
  /** Titik jangkar pada elemen tujuan (default: center). */
  toAnchor?: BeamAnchor;
  /** Jenis lintasan: kurva kuadratik atau siku-siku 90 derajat (orthogonal) untuk bagan organisasi. */
  pathType?: BeamPathType;
  /** Rasio posisi garis belok horizontal (0–1) untuk lintasan orthogonal (default: 0.5). */
  midRatio?: number;
  /** Radius sudut halus untuk lintasan orthogonal (default: 8px). */
  cornerRadius?: number;
  /** Kelengkungan kurva (px) saat pathType="curve". */
  curvature?: number;
  /** Garis dasar putus-putus untuk Garis Koordinasi (default: false). */
  dashed?: boolean;
  /** Membalik arah aliran cahaya. */
  reverse?: boolean;
  /** Durasi 1 siklus aliran (detik). */
  duration?: number;
  /** Jeda awal animasi (detik). */
  delay?: number;
  /** Panjang cahaya dalam persen lintasan (0–100). */
  beamLength?: number;
  /** Warna lintasan dasar statis. */
  pathColor?: string;
  pathWidth?: number;
  pathOpacity?: number;
  /** Warna gradien aliran cahaya. */
  gradientStartColor?: string;
  gradientStopColor?: string;
  /** Offset titik awal & akhir dari titik jangkar (px). */
  startXOffset?: number;
  startYOffset?: number;
  endXOffset?: number;
  endYOffset?: number;
  /** Aktifkan atau hentikan animasi aliran cahaya (default: true). */
  animated?: boolean;
};

const keyframes = `@keyframes ui-beam{from{stroke-dashoffset:var(--beam-from)}to{stroke-dashoffset:var(--beam-to)}}`;

function resolveAnchor(
  rect: DOMRect,
  box: DOMRect,
  scaleX: number,
  scaleY: number,
  anchor: BeamAnchor,
): { x: number; y: number } {
  const left = (rect.left - box.left) / scaleX;
  const top = (rect.top - box.top) / scaleY;
  const w = rect.width / scaleX;
  const h = rect.height / scaleY;

  switch (anchor) {
    case 'top':
      return { x: left + w / 2, y: top };
    case 'bottom':
      return { x: left + w / 2, y: top + h };
    case 'left':
      return { x: left, y: top + h / 2 };
    case 'right':
      return { x: left + w, y: top + h / 2 };
    default:
      return { x: left + w / 2, y: top + h / 2 };
  }
}

function buildOrthogonalPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  fromAnchor: BeamAnchor,
  toAnchor: BeamAnchor,
  midRatio: number,
  cornerRadius: number,
): string {
  // L-shape siku (turun vertikal dari bawah induk lalu belok horizontal masuk ke samping anak)
  if (
    (fromAnchor === 'bottom' || fromAnchor === 'top') &&
    (toAnchor === 'left' || toAnchor === 'right')
  ) {
    const dy = y2 - y1;
    const dx = x2 - x1;
    const r = Math.min(cornerRadius, Math.abs(dy) / 2, Math.abs(dx) / 2);
    if (r < 1) {
      return `M ${x1},${y1} L ${x1},${y2} L ${x2},${y2}`;
    }
    const sy = Math.sign(dy);
    const sx = Math.sign(dx);
    return [
      `M ${x1},${y1}`,
      `L ${x1},${y2 - sy * r}`,
      `Q ${x1},${y2} ${x1 + sx * r},${y2}`,
      `L ${x2},${y2}`,
    ].join(' ');
  }

  const isHorizontal =
    fromAnchor === 'left' || fromAnchor === 'right' || toAnchor === 'left' || toAnchor === 'right';

  if (isHorizontal) {
    if (Math.abs(y2 - y1) < 2) {
      return `M ${x1},${y1} L ${x2},${y2}`;
    }
    const midX = x1 + (x2 - x1) * midRatio;
    const dx1 = midX - x1;
    const dy = y2 - y1;
    const dx2 = x2 - midX;
    const r = Math.min(cornerRadius, Math.abs(dx1) / 2, Math.abs(dy) / 2, Math.abs(dx2) / 2);
    if (r < 1) {
      return `M ${x1},${y1} L ${midX},${y1} L ${midX},${y2} L ${x2},${y2}`;
    }
    const sx1 = Math.sign(dx1);
    const sy = Math.sign(dy);
    const sx2 = Math.sign(dx2);
    return [
      `M ${x1},${y1}`,
      `L ${midX - sx1 * r},${y1}`,
      `Q ${midX},${y1} ${midX},${y1 + sy * r}`,
      `L ${midX},${y2 - sy * r}`,
      `Q ${midX},${y2} ${midX + sx2 * r},${y2}`,
      `L ${x2},${y2}`,
    ].join(' ');
  }

  // Vertikal (top-down / bottom-up) — standar bagan struktur organisasi
  if (Math.abs(x2 - x1) < 2) {
    return `M ${x1},${y1} L ${x2},${y2}`;
  }

  const midY = y1 + (y2 - y1) * midRatio;
  const dy1 = midY - y1;
  const dx = x2 - x1;
  const dy2 = y2 - midY;
  const r = Math.min(cornerRadius, Math.abs(dy1) / 2, Math.abs(dx) / 2, Math.abs(dy2) / 2);

  if (r < 1) {
    return `M ${x1},${y1} L ${x1},${midY} L ${x2},${midY} L ${x2},${y2}`;
  }

  const sy1 = Math.sign(dy1);
  const sx = Math.sign(dx);
  const sy2 = Math.sign(dy2);

  return [
    `M ${x1},${y1}`,
    `L ${x1},${midY - sy1 * r}`,
    `Q ${x1},${midY} ${x1 + sx * r},${midY}`,
    `L ${x2 - sx * r},${midY}`,
    `Q ${x2},${midY} ${x2},${midY + sy2 * r}`,
    `L ${x2},${y2}`,
  ].join(' ');
}

/**
 * Komponen `AnimatedBeam` berbasis `@shadcnuikit/animatedbeam14` (SVG + CSS keyframes + ResizeObserver).
 * Mendukung lintasan kurva halus maupun siku-siku 90° (orthogonal) serta garis koordinasi putus-putus.
 */
function AnimatedBeam({
  containerRef,
  fromRef,
  toRef,
  fromAnchor = 'center',
  toAnchor = 'center',
  pathType = 'curve',
  midRatio = 0.5,
  cornerRadius = 8,
  curvature = 0,
  dashed = false,
  reverse = false,
  duration = 2.4,
  delay = 0,
  beamLength = 22,
  pathColor = 'var(--muted-foreground)',
  pathWidth = 2,
  pathOpacity = 0.28,
  gradientStartColor = '#639cf5',
  gradientStopColor = '#8b8cf8',
  startXOffset = 0,
  startYOffset = 0,
  endXOffset = 0,
  endYOffset = 0,
  animated = true,
  className,
  ...props
}: AnimatedBeamProps) {
  const id = React.useId().replace(/:/g, '');
  const [geometry, setGeometry] = React.useState({
    d: '',
    width: 0,
    height: 0,
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 0,
  });

  React.useEffect(() => {
    const update = () => {
      const container = containerRef.current;
      const from = fromRef.current;
      const to = toRef.current;
      if (!container || !from || !to) return;

      const box = container.getBoundingClientRect();
      const a = from.getBoundingClientRect();
      const b = to.getBoundingClientRect();

      const scaleX = container.offsetWidth > 0 ? box.width / container.offsetWidth : 1;
      const scaleY = container.offsetHeight > 0 ? box.height / container.offsetHeight : 1;

      const p1 = resolveAnchor(a, box, scaleX, scaleY, fromAnchor);
      const p2 = resolveAnchor(b, box, scaleX, scaleY, toAnchor);

      const x1 = p1.x + startXOffset;
      const y1 = p1.y + startYOffset;
      const x2 = p2.x + endXOffset;
      const y2 = p2.y + endYOffset;

      let d: string;
      if (pathType === 'orthogonal') {
        d = buildOrthogonalPath(x1, y1, x2, y2, fromAnchor, toAnchor, midRatio, cornerRadius);
      } else {
        const cx = (x1 + x2) / 2;
        const cy = (y1 + y2) / 2 - curvature;
        d = `M ${x1},${y1} Q ${cx},${cy} ${x2},${y2}`;
      }

      setGeometry({
        d,
        width: container.offsetWidth || box.width,
        height: container.offsetHeight || box.height,
        x1,
        y1,
        x2,
        y2,
      });
    };

    const rafId = requestAnimationFrame(update);
    const timeoutId = window.setTimeout(update, 120);
    const observer = new ResizeObserver(update);
    for (const el of [containerRef.current, fromRef.current, toRef.current]) {
      if (el) observer.observe(el);
    }
    window.addEventListener('resize', update);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [
    containerRef,
    fromRef,
    toRef,
    fromAnchor,
    toAnchor,
    pathType,
    midRatio,
    cornerRadius,
    curvature,
    startXOffset,
    startYOffset,
    endXOffset,
    endYOffset,
  ]);

  const gap = 100 - beamLength;
  const range = reverse ? { from: -100, to: beamLength } : { from: beamLength, to: -100 };

  return (
    <>
      <style href="ui-animated-beam-keyframes" precedence="default">
        {keyframes}
      </style>
      <svg
        aria-hidden="true"
        data-slot="animated-beam"
        width={geometry.width}
        height={geometry.height}
        viewBox={`0 0 ${geometry.width} ${geometry.height}`}
        fill="none"
        className={cn('pointer-events-none absolute inset-0 overflow-visible', className)}
        {...props}
      >
        <defs>
          <linearGradient
            id={`beam-${id}`}
            gradientUnits="userSpaceOnUse"
            x1={reverse ? geometry.x2 : geometry.x1}
            y1={reverse ? geometry.y2 : geometry.y1}
            x2={reverse ? geometry.x1 : geometry.x2}
            y2={reverse ? geometry.y1 : geometry.y2}
          >
            <stop offset="0" stopColor={gradientStartColor} />
            <stop offset="1" stopColor={gradientStopColor} />
          </linearGradient>
        </defs>
        <path
          d={geometry.d}
          stroke={pathColor}
          strokeWidth={pathWidth}
          strokeOpacity={pathOpacity}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={dashed ? '5 5' : undefined}
        />
        {animated ? (
          <path
            d={geometry.d}
            pathLength={100}
            stroke={`url(#beam-${id})`}
            strokeWidth={pathWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={`${beamLength} ${gap + 100}`}
            className="motion-reduce:hidden"
            style={
              {
                '--beam-from': range.from,
                '--beam-to': range.to,
                strokeDashoffset: range.from,
                animation: `ui-beam ${duration}s linear ${delay}s infinite`,
              } as React.CSSProperties
            }
          />
        ) : null}
      </svg>
    </>
  );
}

export { AnimatedBeam, type AnimatedBeamProps };
