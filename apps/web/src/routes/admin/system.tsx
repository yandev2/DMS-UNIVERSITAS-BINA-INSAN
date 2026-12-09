import { SYSTEM_MAINTENANCE_PERMISSIONS } from '@dms/shared';
import { createFileRoute } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';
import { AdminShell } from '@/components/shared/admin-shell';
import { Card, CardContent } from '@/components/ui/card';
import { useCurrentUserQuery } from '@/features/auth/api';
import { SystemMaintenancePage } from '@/features/operations/components/system-maintenance-page';
import { parseAdminListSearch } from '@/lib/route-search';

export const Route = createFileRoute('/admin/system')({
  validateSearch: parseAdminListSearch,
  component: AdminSystemRoute,
});

function AdminSystemRoute() {
  const meQuery = useCurrentUserQuery();
  const user = meQuery.data;
  const canAccess =
    Boolean(user?.roles.includes('super_admin')) ||
    SYSTEM_MAINTENANCE_PERMISSIONS.some((p) => Boolean(user?.permissions.includes(p)));

  return (
    <AdminShell>
      {meQuery.isLoading ? null : canAccess ? (
        <SystemMaintenancePage />
      ) : (
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm text-destructive">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>
              Anda tidak memiliki izin untuk mengakses halaman Sistem, Kesehatan &amp; Backup.
            </span>
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
