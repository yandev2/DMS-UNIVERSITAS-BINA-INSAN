import { createFileRoute } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';
import { AdminShell } from '@/components/shared/admin-shell';
import { Card, CardContent } from '@/components/ui/card';
import { useCurrentUserQuery } from '@/features/auth/api';
import { CategoriesPage } from '@/features/master/components/categories-page';
import { hasAnyClientPermission } from '@/lib/rbac';
import { parseAdminListSearch } from '@/lib/route-search';

const CATEGORY_ROUTE_PERMISSIONS = [
  'create:document_category',
  'update:document_category',
] as const;

export const Route = createFileRoute('/admin/categories')({
  validateSearch: parseAdminListSearch,
  component: AdminCategoriesRoute,
});

function AdminCategoriesRoute() {
  const meQuery = useCurrentUserQuery();
  const canAccess = hasAnyClientPermission(meQuery.data, CATEGORY_ROUTE_PERMISSIONS);

  return (
    <AdminShell>
      {meQuery.isLoading ? null : canAccess ? (
        <CategoriesPage />
      ) : (
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm text-destructive">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>
              Anda tidak memiliki izin untuk mengakses halaman Kategori &amp; Persetujuan.
            </span>
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
