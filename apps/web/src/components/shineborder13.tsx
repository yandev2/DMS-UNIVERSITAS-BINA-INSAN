import { SparklesIcon } from 'lucide-react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ShineBorder } from '@/components/ui/shine-border';
import { Skeleton } from '@/components/ui/skeleton';

export default function ShineBorderAiSummary() {
  return (
    <Card className="relative w-full max-w-sm">
      {/* İki huzme ters yönde döner ve kenarda kesişir. */}
      <ShineBorder variant="beam" borderWidth={1.5} duration={4} color="var(--color-violet-500)" />
      <ShineBorder
        variant="beam"
        borderWidth={1.5}
        duration={4}
        reverse
        color="var(--color-sky-400)"
      />
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <SparklesIcon className="size-4" />
          AI summary
        </CardTitle>
        <CardDescription>Reading 12 customer interviews...</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2.5">
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-11/12" />
        <Skeleton className="h-3 w-4/5" />
        <Skeleton className="h-3 w-2/3" />
        <div className="flex gap-2 pt-2">
          <Skeleton className="h-6 w-20 rounded-full" />
          <Skeleton className="h-6 w-16 rounded-full" />
          <Skeleton className="h-6 w-24 rounded-full" />
        </div>
      </CardContent>
    </Card>
  );
}
