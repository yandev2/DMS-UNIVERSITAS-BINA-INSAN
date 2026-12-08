import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { ShineBorder } from '@/components/ui/shine-border';
import { cn } from '@/lib/utils';

export interface ShineStatCardProps {
  children: ReactNode;
  className?: string;
  /** Warna huzme pertama (default: violet-500 sesuai preset @shadcnuikit/shineborder13). */
  primaryColor?: string;
  /** Warna huzme kedua berlawanan arah (default: sky-400 sesuai preset @shadcnuikit/shineborder13). */
  secondaryColor?: string;
  /** Durasi 1 putaran penuh dalam detik (default: 4). */
  duration?: number;
  /** Ketebalan border cahaya dalam px (default: 1.5). */
  borderWidth?: number;
}

/**
 * Kartu statistik berbasis pola `@shadcnuikit/shineborder13`:
 * dua huzme `ShineBorder` (`variant="beam"`) berputar berlawanan arah mengelilingi kartu.
 */
export function ShineStatCard({
  children,
  className,
  primaryColor = '#2563eb',
  secondaryColor = '#0ea5e9',
  duration = 7,
  borderWidth = 1.5,
}: ShineStatCardProps) {
  return (
    <Card className={cn('relative overflow-hidden', className)}>
      <ShineBorder
        variant="beam"
        borderWidth={borderWidth}
        duration={duration}
        color={primaryColor}
        className="opacity-85"
      />
      <ShineBorder
        variant="beam"
        borderWidth={borderWidth}
        duration={duration}
        reverse
        color={secondaryColor}
        className="opacity-85"
      />
      {children}
    </Card>
  );
}
