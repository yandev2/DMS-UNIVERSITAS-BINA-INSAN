import { createFileRoute } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';
import { AdminShell } from '@/components/shared/admin-shell';
import { Card, CardContent } from '@/components/ui/card';
import { useCurrentUserQuery } from '@/features/auth/api';
import { UnitHierarchyPage } from '@/features/master/components/unit-hierarchy-page';
import { hasClientPermission } from '@/lib/rbac';
import { parseAdminListSearch } from '@/lib/route-search';

export const Route = createFileRoute('/admin/units/hierarchy')({
  validateSearch: parseAdminListSearch,
  component: AdminUnitHierarchyRoute,
});

function AdminUnitHierarchyRoute() {
  const meQuery = useCurrentUserQuery();
  const canAccess = hasClientPermission(meQuery.data, 'view_any:unit');

  return (
    <AdminShell>
      {meQuery.isLoading ? null : canAccess ? (
        <UnitHierarchyPage />
      ) : (
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm text-destructive">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>Anda tidak memiliki izin untuk mengakses halaman Hierarki Unit.</span>
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
