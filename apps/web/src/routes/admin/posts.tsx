import { createFileRoute } from '@tanstack/react-router';
import { AdminShell } from '@/components/shared/admin-shell';
import {
  AdminPostsCmsPage,
  type PostsInitialSearch,
} from '@/features/posts/components/admin-posts-cms-page';

export const Route = createFileRoute('/admin/posts')({
  validateSearch: (search: Record<string, unknown>): PostsInitialSearch => {
    const status =
      typeof search['status'] === 'string' && search['status'] ? search['status'] : undefined;
    return { ...(status ? { status } : {}) };
  },
  component: AdminPostsRoute,
});

function AdminPostsRoute() {
  const search = Route.useSearch();
  return (
    <AdminShell>
      <AdminPostsCmsPage initialSearch={search} />
    </AdminShell>
  );
}
