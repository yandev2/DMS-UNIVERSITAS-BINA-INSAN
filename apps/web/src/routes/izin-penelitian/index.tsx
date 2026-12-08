import { createFileRoute } from '@tanstack/react-router';
import { publicLandingQueryOptions } from '@/features/posts/api';
import { PublicPermitFormPage } from '@/features/research-permits/components/public-permit-form-page';

export const Route = createFileRoute('/izin-penelitian/')({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(publicLandingQueryOptions()).catch(() => undefined);
  },
  component: PublicResearchPermitRoute,
});

function PublicResearchPermitRoute() {
  return <PublicPermitFormPage />;
}
