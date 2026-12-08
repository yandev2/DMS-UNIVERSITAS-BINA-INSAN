import { createFileRoute } from '@tanstack/react-router';
import { publicLandingQueryOptions, publicPostDetailQueryOptions } from '@/features/posts/api';
import { PublicNewsDetailPage } from '@/features/posts/components/public-news-detail-page';

export const Route = createFileRoute('/berita/$slug')({
  loader: async ({ context, params }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(publicLandingQueryOptions()).catch(() => undefined),
      context.queryClient
        .ensureQueryData(publicPostDetailQueryOptions(params.slug))
        .catch(() => undefined),
    ]);
  },
  component: PublicNewsDetailRoute,
});

function PublicNewsDetailRoute() {
  const { slug } = Route.useParams();
  return <PublicNewsDetailPage slug={slug} />;
}
