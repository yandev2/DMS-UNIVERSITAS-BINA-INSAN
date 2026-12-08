import { createFileRoute } from '@tanstack/react-router';
import { publicLandingQueryOptions } from '@/features/posts/api';
import { PublicPermitStatusPage } from '@/features/research-permits/components/public-permit-status-page';

export const Route = createFileRoute('/izin-penelitian/status')({
  validateSearch: (search: Record<string, unknown>): { code?: string; nim?: string } => ({
    ...(typeof search['code'] === 'string' ? { code: search['code'] } : {}),
    ...(typeof search['nim'] === 'string' ? { nim: search['nim'] } : {}),
  }),
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(publicLandingQueryOptions()).catch(() => undefined);
  },
  component: PublicResearchPermitStatusRoute,
});

function PublicResearchPermitStatusRoute() {
  const { code, nim } = Route.useSearch();
  return <PublicPermitStatusPage initialCode={code} initialNim={nim} />;
}
