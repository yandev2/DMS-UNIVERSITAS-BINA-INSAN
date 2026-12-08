import * as React from 'react';

import { cn } from '@/lib/utils';

type ShineBorderVariant = 'sweep' | 'beam' | 'aurora' | 'dashed';

type ShineBorderProps = Omit<React.ComponentProps<'div'>, 'color'> & {
  /** sweep: kenarda gezen yumuşak parıltı. beam: kenarı dolaşan tek ışık
   *  huzmesi. aurora: dönen çok renkli halka. dashed: kenarda yürüyen kesikli
   *  çizgi (seçim çerçevesi gibi). */
  variant?: ShineBorderVariant;
  /** Kenarlık kalınlığı (px). */
  borderWidth?: number;
  /** Bir turun süresi (saniye). */
  duration?: number;
  /** Tek renk ya da renk listesi; CSS değişkeni de olabilir. */
  color?: string | string[];
  /** Kenarlığın dışına yumuşak bir ışıma ekler. Kapsayıcı `isolate` olmalı ve
   *  overflow-hidden olmamalı; yoksa ışıma arka planın arkasında kalır. */
  glow?: boolean;
  /** Animasyon yönünü ters çevirir. */
  reverse?: boolean;
  /** Animasyonu durdurur; ör. yalnızca odakta ya da hover'da oynatmak için. */
  paused?: boolean;
};

// @property sayesinde açı yumuşak geçiş yapabiliyor; conic-gradient dönerken
// atlama olmuyor. React 19 bu stili head'e tek sefer taşıyor.
const keyframes = `@property --shine-angle{syntax:"<angle>";inherits:false;initial-value:0deg}@keyframes shine-sweep{0%{background-position:0% 0%}50%{background-position:100% 100%}to{background-position:0% 0%}}@keyframes shine-spin{to{--shine-angle:360deg}}@keyframes shine-dash{to{background-position:var(--shine-dash) 0,calc(var(--shine-dash) * -1) 100%,0 calc(var(--shine-dash) * -1),100% var(--shine-dash)}}`;

function toList(color: string | string[]) {
  return Array.isArray(color) ? color : [color];
}

function backgroundFor(variant: ShineBorderVariant, colors: string[]) {
  const stops = colors.join(',');
  switch (variant) {
    case 'beam':
      return `conic-gradient(from var(--shine-angle),transparent 0deg 250deg,${stops},transparent 340deg 360deg)`;
    case 'aurora':
      return `conic-gradient(from var(--shine-angle),${stops},${colors[0]})`;
    case 'dashed': {
      const c = colors[0];
      const dash = `${c} 0 50%,transparent 50% 100%`;
      return `linear-gradient(90deg,${dash}),linear-gradient(90deg,${dash}),linear-gradient(0deg,${dash}),linear-gradient(0deg,${dash})`;
    }
    default:
      return `radial-gradient(transparent,transparent,${stops},transparent,transparent)`;
  }
}

/**
 * Kapsayıcının kenarına animasyonlu bir parıltı çizer. Kapsayıcı `relative`
 * olmalı; ShineBorder onun içinde mutlak konumlanır, köşe yarıçapını devralır
 * ve tıklamaları engellemez. Hareket azaltma tercihinde animasyon durur.
 */
function ShineBorder({
  variant = 'sweep',
  borderWidth = 1,
  duration = 8,
  color = 'var(--primary)',
  glow = false,
  reverse = false,
  paused = false,
  className,
  style,
  ...props
}: ShineBorderProps) {
  const colors = toList(color);
  const background = backgroundFor(variant, colors);
  const dashed = variant === 'dashed';

  const animation = {
    sweep: `shine-sweep ${duration}s linear infinite`,
    beam: `shine-spin ${duration}s linear infinite`,
    aurora: `shine-spin ${duration}s linear infinite`,
    dashed: `shine-dash ${duration}s linear infinite`,
  }[variant];

  const shared: React.CSSProperties = {
    backgroundImage: background,
    animation,
    animationDirection: reverse ? 'reverse' : undefined,
    animationPlayState: paused ? 'paused' : undefined,
    ...(variant === 'sweep' && { backgroundSize: '300% 300%' }),
    ...(dashed && {
      ['--shine-dash' as string]: '16px',
      backgroundSize: '16px 100%,16px 100%,100% 16px,100% 16px',
      backgroundRepeat: 'repeat-x,repeat-x,repeat-y,repeat-y',
      backgroundPosition: '0 0,0 100%,0 0,100% 0',
    }),
  };

  return (
    <>
      <style href="ui-shine-border-keyframes" precedence="default">
        {keyframes}
      </style>
      {glow && (
        <div
          aria-hidden="true"
          data-slot="shine-border-glow"
          className="pointer-events-none absolute -inset-px -z-10 rounded-[inherit] opacity-60 blur-md will-change-[background] motion-reduce:animate-none!"
          style={shared}
        />
      )}
      <div
        aria-hidden="true"
        data-slot="shine-border"
        data-variant={variant}
        className={cn(
          // z-[1]: arka planı olan içerik (ör. InputGroup) halkayı örtmesin.
          'pointer-events-none absolute inset-0 z-[1] rounded-[inherit] will-change-[background] motion-reduce:animate-none!',
          className,
        )}
        style={{
          ...shared,
          padding: borderWidth,
          // Yalnızca padding alanı (kenarlık) görünsün: içerik kutusu maskeden düşülüyor.
          mask: 'linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)',
          WebkitMask: 'linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0)',
          WebkitMaskComposite: 'xor',
          ...(dashed && {
            backgroundSize: `16px ${borderWidth}px,16px ${borderWidth}px,${borderWidth}px 16px,${borderWidth}px 16px`,
          }),
          ...style,
        }}
        {...props}
      />
    </>
  );
}

export { ShineBorder };
export type { ShineBorderProps, ShineBorderVariant };
