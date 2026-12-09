import { PERMISSIONS } from '@dms/shared';
import { createFileRoute } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';
import { AdminShell } from '@/components/shared/admin-shell';
import { Card, CardContent } from '@/components/ui/card';
import { useCurrentUserQuery } from '@/features/auth/api';
import {
  AdminPostsCmsPage,
  type PostsInitialSearch,
} from '@/features/posts/components/admin-posts-cms-page';
import { hasAnyClientPermission } from '@/lib/rbac';

const POSTS_ROUTE_PERMISSIONS = [
  'view_any:post',
  'view:post',
  PERMISSIONS.POST_MODERATE,
  PERMISSIONS.CMS_MANAGE_LANDING_PAGE,
] as const;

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
  const meQuery = useCurrentUserQuery();
  const canAccess = hasAnyClientPermission(meQuery.data, POSTS_ROUTE_PERMISSIONS);

  return (
    <AdminShell>
      {meQuery.isLoading ? null : canAccess ? (
        <AdminPostsCmsPage initialSearch={search} />
      ) : (
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm text-destructive">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>
              Anda tidak memiliki izin untuk mengakses halaman Berita, Dokumentasi &amp; CMS.
            </span>
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
