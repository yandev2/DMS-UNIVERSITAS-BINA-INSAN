import { createFileRoute } from '@tanstack/react-router';
import { publicLandingQueryOptions, publicPostsQueryOptions } from '@/features/posts/api';
import { PublicNewsListPage } from '@/features/posts/components/public-news-list-page';
import { parseAdminListSearch } from '@/lib/route-search';

export const Route = createFileRoute('/berita/')({
  validateSearch: parseAdminListSearch,
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(publicLandingQueryOptions()).catch(() => undefined),
      context.queryClient
        .ensureQueryData(publicPostsQueryOptions({ page: 1 }))
        .catch(() => undefined),
    ]);
  },
  component: PublicNewsListRoute,
});

function PublicNewsListRoute() {
  return <PublicNewsListPage />;
}
