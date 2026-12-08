import { createFileRoute } from '@tanstack/react-router';
import { publicLandingQueryOptions } from '@/features/posts/api';
import { PublicLandingPage } from '@/features/posts/components/public-landing-page';

export const Route = createFileRoute('/')({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(publicLandingQueryOptions()).catch(() => undefined);
  },
  component: PublicLandingPage,
});
